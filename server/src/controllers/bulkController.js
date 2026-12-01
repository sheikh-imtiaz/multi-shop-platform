// Week 6 - Bulk upload and export (S7)
// Flow: download template -> upload file -> server checks every row -> preview -> import -> history / error report.
// One controller for two targets:
//   'catalogue' -> admin uploads into the shared catalogue
//   'shop'      -> owner uploads into their own shop products (mode 'create', or 'update' for price / stock only)
const multer = require('multer');
const { Op } = require('sequelize');
const { sequelize, UploadBatch, CatalogueProduct, Product, Category, Unit } = require('../models');
const { AppError, asyncHandler, ok, getPagination, paged } = require('../utils/helpers');
const { readRows, toCsv, toXlsx } = require('../utils/csv');

const MAX_ROWS = 5000;

// File stays in memory (we only need to read it once)
const uploadFile = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }).single('file');

// Columns for each template
const COLUMNS = {
  catalogue: ['name', 'barcode', 'brand', 'unit_code', 'category', 'description'],
  shop: ['name', 'barcode', 'brand', 'unit_code', 'category', 'price', 'sale_price', 'stock', 'low_stock_level', 'description'],
  update: ['product_id', 'barcode', 'price', 'sale_price', 'stock'],
};
const EXAMPLES = {
  catalogue: { name: 'Anchor Blue Milk 2L', barcode: '9415007001234', brand: 'Anchor', unit_code: 'ea', category: 'Milk', description: 'Standard milk' },
  shop: { name: 'Anchor Blue Milk 2L', barcode: '9415007001234', brand: 'Anchor', unit_code: 'ea', category: 'Dairy', price: '4.50', sale_price: '', stock: '24', low_stock_level: '5', description: '' },
  update: { product_id: '', barcode: '9415007001234', price: '4.20', sale_price: '', stock: '30' },
};

const text = (v) => (v === undefined || v === null ? '' : String(v).trim());
const isMoney = (v) => /^\d+(\.\d{1,2})?$/.test(v);
const isWhole = (v) => /^\d+$/.test(v);

function makeBulkController(target) {
  const shopIdOf = (req) => (target === 'shop' ? req.shop.id : null);
  const columnsFor = (mode) => (mode === 'update' ? COLUMNS.update : COLUMNS[target]);

  // Lookups loaded once per upload: units by code, categories by name, existing products by barcode
  async function loadLookups(req) {
    const units = await Unit.findAll();
    const categories = await Category.findAll({ where: { shopId: shopIdOf(req) } });
    let existing;
    if (target === 'catalogue') {
      // paranoid:false: a soft-deleted product still owns its barcode (the column is unique)
      existing = await CatalogueProduct.findAll({ where: { barcode: { [Op.ne]: null } }, attributes: ['id', 'barcode', 'deletedAt'], paranoid: false });
    } else {
      existing = await Product.findAll({ where: { shopId: req.shop.id }, attributes: ['id', 'barcode'] });
    }
    return {
      unitByCode: new Map(units.map((u) => [u.code.toLowerCase(), u.id])),
      categoryByName: new Map(categories.map((c) => [c.name.toLowerCase(), c.id])),
      productByBarcode: new Map(existing.filter((p) => p.barcode).map((p) => [p.barcode, p.id])),
      productIds: new Set(existing.map((p) => p.id)),
    };
  }

  // Check one row. Returns { row, values, data, action, errors, targetId }
  function checkRow(values, index, ctx) {
    const errors = [];
    const data = {};
    const barcode = text(values.barcode);
    const rowNumber = index + 2; // +1 for header, +1 because spreadsheets start at 1

    // Same barcode twice in one file
    if (barcode) {
      if (ctx.seenBarcodes.has(barcode)) errors.push(`Barcode repeated in file (row ${ctx.seenBarcodes.get(barcode)})`);
      else ctx.seenBarcodes.set(barcode, rowNumber);
    }

    /* ----- bulk price / stock update ----- */
    if (ctx.mode === 'update') {
      const pid = text(values.product_id);
      let targetId = null;
      if (pid) targetId = ctx.lookups.productIds.has(Number(pid)) ? Number(pid) : null;
      else if (barcode) targetId = ctx.lookups.productByBarcode.get(barcode) || null;
      if (!pid && !barcode) errors.push('Give product_id or barcode');
      else if (!targetId) errors.push('Product not found in your shop');

      const price = text(values.price);
      const sale = text(values.sale_price);
      const stock = text(values.stock);
      if (price) (isMoney(price) ? (data.price = Number(price)) : errors.push('price must be a number like 4.50'));
      if (sale) (isMoney(sale) ? (data.salePrice = Number(sale)) : errors.push('sale_price must be a number'));
      if (stock) (isWhole(stock) ? (data.stock = Number(stock)) : errors.push('stock must be a whole number'));
      if (!price && !sale && !stock) errors.push('Nothing to update (price, sale_price or stock)');
      if (data.price !== undefined && data.salePrice !== undefined && data.salePrice >= data.price) errors.push('sale_price must be lower than price');

      return { row: rowNumber, values, data, targetId, errors, action: errors.length ? 'error' : 'update' };
    }

    /* ----- create (catalogue or shop) ----- */
    data.name = text(values.name);
    if (!data.name) errors.push('name is required');
    else if (data.name.length > 150) errors.push('name is too long (150 max)');
    data.barcode = barcode || null;
    data.brand = text(values.brand) || null;
    data.description = text(values.description) || null;

    const unitCode = text(values.unit_code).toLowerCase();
    if (unitCode) {
      data.unitId = ctx.lookups.unitByCode.get(unitCode);
      if (!data.unitId) errors.push(`Unknown unit_code "${unitCode}"`);
    }
    const catName = text(values.category).toLowerCase();
    if (catName) {
      data.categoryId = ctx.lookups.categoryByName.get(catName);
      if (!data.categoryId) errors.push(`Unknown category "${values.category}"`);
    }

    if (target === 'shop') {
      const price = text(values.price);
      const sale = text(values.sale_price);
      const stock = text(values.stock);
      const low = text(values.low_stock_level);
      if (!price) errors.push('price is required');
      else if (!isMoney(price)) errors.push('price must be a number like 4.50');
      else data.price = Number(price);
      if (sale) {
        if (!isMoney(sale)) errors.push('sale_price must be a number');
        else if (data.price !== undefined && Number(sale) >= data.price) errors.push('sale_price must be lower than price');
        else data.salePrice = Number(sale);
      }
      if (stock && !isWhole(stock)) errors.push('stock must be a whole number');
      else data.stock = stock ? Number(stock) : 0;
      if (low && !isWhole(low)) errors.push('low_stock_level must be a whole number');
      else if (low) data.lowStockLevel = Number(low);
    }

    // Does this product already exist? (matched by barcode)
    const targetId = barcode ? ctx.lookups.productByBarcode.get(barcode) || null : null;
    let action = 'create';
    if (errors.length) action = 'error';
    else if (targetId) action = ctx.updateExisting ? 'update' : 'skip';

    return { row: rowNumber, values, data, targetId, errors, action };
  }

  // Load a batch, only inside the user's own scope
  async function findBatch(req) {
    const batch = await UploadBatch.findOne({ where: { id: req.params.id, target, shopId: shopIdOf(req) } });
    if (!batch) throw new AppError('Upload not found', 404);
    return batch;
  }

  const summary = (b) => {
    const json = b.toJSON();
    delete json.rows;
    return json;
  };

  return {
    uploadFile,

    // GET template?format=csv|xlsx&mode=create|update
    template: asyncHandler(async (req, res) => {
      const mode = req.query.mode === 'update' && target === 'shop' ? 'update' : 'create';
      const key = mode === 'update' ? 'update' : target;
      const headers = COLUMNS[key];
      const fileName = `${target}-${mode}-template`;
      if (req.query.format === 'xlsx') {
        const buf = await toXlsx(headers, EXAMPLES[key]);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}.xlsx"`);
        return res.send(Buffer.from(buf));
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}.csv"`);
      res.send(toCsv(headers, [EXAMPLES[key]]));
    }),

    // POST upload (form-data: file, mode, updateExisting) -> checks rows and saves a preview batch
    upload: asyncHandler(async (req, res) => {
      if (!req.file) throw new AppError('Choose a file to upload', 400);
      const mode = req.body.mode === 'update' && target === 'shop' ? 'update' : 'create';
      const updateExisting = req.body.updateExisting === 'true' || req.body.updateExisting === true;

      const rows = await readRows(req.file);
      if (!rows.length) throw new AppError('The file has no data rows', 400);
      if (rows.length > MAX_ROWS) throw new AppError(`Up to ${MAX_ROWS} rows per file. This file has ${rows.length}.`, 400);

      // The file must have the key columns of the template
      const needed = mode === 'update' ? ['price', 'stock'] : ['name'];
      const headers = Object.keys(rows[0]);
      const missing = needed.filter((h) => !headers.includes(h));
      if (mode === 'update' && missing.length === 2) throw new AppError('File needs a price or stock column', 400);
      if (mode === 'create' && missing.length) throw new AppError(`Missing column(s): ${missing.join(', ')}. Please use the template.`, 400);

      const ctx = { mode, updateExisting, lookups: await loadLookups(req), seenBarcodes: new Map() };
      const checked = rows.map((values, i) => checkRow(values, i, ctx));
      const errorRows = checked.filter((r) => r.action === 'error').length;

      const batch = await UploadBatch.create({
        target,
        shopId: shopIdOf(req),
        userId: req.user.id,
        fileName: req.file.originalname,
        mode,
        updateExisting,
        totalRows: checked.length,
        validRows: checked.length - errorRows,
        errorRows,
        rows: checked,
      });
      ok(res, { batch: summary(batch), rows: checked }, 'File checked. Review the preview, then import.', 201);
    }),

    // GET /:id -> batch with all rows (for the preview table)
    view: asyncHandler(async (req, res) => {
      const batch = await findBatch(req);
      ok(res, { batch: summary(batch), rows: batch.rows });
    }),

    // POST /:id/import -> saves valid rows in one transaction (all or nothing)
    import: asyncHandler(async (req, res) => {
      const batch = await findBatch(req);
      if (batch.status !== 'preview') throw new AppError('This upload was already imported or cancelled', 400);
      const rows = batch.rows || [];
      const toCreate = rows.filter((r) => r.action === 'create').map((r) => r.data);
      const toUpdate = rows.filter((r) => r.action === 'update');
      const Model = target === 'catalogue' ? CatalogueProduct : Product;

      await sequelize.transaction(async (t) => {
        if (toCreate.length) {
          const extra = target === 'shop' ? { shopId: batch.shopId, images: [] } : {};
          await Model.bulkCreate(
            toCreate.map((d) => ({ ...d, ...extra })),
            { transaction: t }
          );
        }
        for (const r of toUpdate) {
          const where = { id: r.targetId };
          if (target === 'shop') where.shopId = batch.shopId; // never update another shop's product
          const record = await Model.findOne({ where, transaction: t, paranoid: target !== 'catalogue' });
          if (!record) continue;
          if (record.deletedAt) await record.restore({ transaction: t }); // re-use a deleted catalogue barcode
          // Do not wipe fields the file left empty
          const changes = Object.fromEntries(Object.entries(r.data).filter(([, v]) => v !== null && v !== undefined));
          await record.update(changes, { transaction: t });
        }
        await batch.update(
          {
            status: 'imported',
            createdCount: toCreate.length,
            updatedCount: toUpdate.length,
            skippedCount: rows.length - toCreate.length - toUpdate.length,
          },
          { transaction: t }
        );
      });
      ok(res, { batch: summary(batch) }, `Imported: ${batch.createdCount} new, ${batch.updatedCount} updated`);
    }),

    // POST /:id/cancel
    cancel: asyncHandler(async (req, res) => {
      const batch = await findBatch(req);
      if (batch.status !== 'preview') throw new AppError('Only a preview can be cancelled', 400);
      await batch.update({ status: 'cancelled' });
      ok(res, { batch: summary(batch) }, 'Upload cancelled');
    }),

    // GET /:id/errors -> CSV of failed rows with the reason
    errorReport: asyncHandler(async (req, res) => {
      const batch = await findBatch(req);
      const failed = (batch.rows || []).filter((r) => r.action === 'error');
      const headers = ['row', ...columnsFor(batch.mode), 'errors'];
      const csv = toCsv(
        headers,
        failed.map((r) => ({ ...r.values, row: r.row, errors: r.errors.join('; ') }))
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="upload-${batch.id}-errors.csv"`);
      res.send(csv);
    }),

    // GET history (newest first, without the row data)
    history: asyncHandler(async (req, res) => {
      const { page, limit, offset } = getPagination(req.query);
      const result = await UploadBatch.findAndCountAll({
        where: { target, shopId: shopIdOf(req) },
        attributes: { exclude: ['rows'] },
        order: [['createdAt', 'DESC']],
        limit,
        offset,
      });
      ok(res, paged(result, page, limit));
    }),

    // GET export -> all products as CSV (same columns as the template, plus id)
    export: asyncHandler(async (req, res) => {
      const units = new Map((await Unit.findAll()).map((u) => [u.id, u.code]));
      const cats = new Map((await Category.findAll({ where: { shopId: shopIdOf(req) } })).map((c) => [c.id, c.name]));
      const records =
        target === 'catalogue'
          ? await CatalogueProduct.findAll({ order: [['name', 'ASC']] })
          : await Product.findAll({ where: { shopId: req.shop.id }, order: [['name', 'ASC']] });

      const rows = records.map((p) => ({
        id: p.id,
        product_id: p.id,
        name: p.name,
        barcode: p.barcode,
        brand: p.brand,
        unit_code: units.get(p.unitId) || '',
        category: cats.get(p.categoryId) || '',
        description: p.description,
        price: p.price,
        sale_price: p.salePrice,
        stock: p.stock,
        low_stock_level: p.lowStockLevel,
        active: p.isActive === undefined ? '' : p.isActive ? 'yes' : 'no',
      }));
      const headers = target === 'catalogue' ? ['id', ...COLUMNS.catalogue] : ['product_id', ...COLUMNS.shop, 'active'];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${target}-products-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.send(toCsv(headers, rows));
    }),
  };
}

module.exports = { makeBulkController };
