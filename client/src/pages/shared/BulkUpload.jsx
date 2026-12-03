// Week 6 - Bulk upload page (S7). scope="admin" uploads into the shared catalogue, scope="owner" into my shop.
// Steps: 1. download template  2. upload file  3. check the preview  4. import  (+ history and error report)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { bulkApi } from '../../api';
import { downloadFile, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { track } from '../../lib/analytics';
import { Button, Pagination, Select, Table } from '../../components/ui';

const ACTION_STYLE = {
  create: 'bg-green-100 text-green-800',
  update: 'bg-blue-100 text-blue-800',
  skip: 'bg-gray-200 text-gray-700',
  error: 'bg-red-100 text-red-800',
};
const ACTION_LABEL = { create: 'New', update: 'Update', skip: 'Skip (exists)', error: 'Error' };
const PREVIEW_PAGE = 50;

export default function BulkUpload({ scope }) {
  const api = useMemo(() => bulkApi(scope), [scope]);
  const toast = useToast();
  const [mode, setMode] = useState('create');
  const [updateExisting, setUpdateExisting] = useState(false);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState(null); // { batch, rows }
  const [showErrorsOnly, setShowErrorsOnly] = useState(false);
  const [previewPage, setPreviewPage] = useState(1);
  const [history, setHistory] = useState({ items: [], pagination: null });
  const [historyPage, setHistoryPage] = useState(1);

  const loadHistory = useCallback(() => {
    api.history({ page: historyPage }).then(setHistory).catch(() => {});
  }, [api, historyPage]);
  useEffect(() => loadHistory(), [loadHistory]);

  const download = (url, params, name) => downloadFile(url, params, name).catch((err) => toast.error(errorMessage(err)));

  const upload = async (e) => {
    e.preventDefault();
    if (!file) return toast.error('Choose a file first');
    setBusy('upload');
    try {
      const res = await api.upload({ file, mode, updateExisting });
      setPreview(res.data);
      setPreviewPage(1);
      setShowErrorsOnly(false);
      toast.success(res.message);
      loadHistory();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const doImport = async () => {
    setBusy('import');
    try {
      const res = await api.import(preview.batch.id);
      toast.success(res.message);
      track('bulk_import', { scope, rows: res.data.batch?.importedRows ?? res.data.batch?.totalRows });
      setPreview({ ...preview, batch: res.data.batch });
      loadHistory();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const cancel = async () => {
    try {
      await api.cancel(preview.batch.id);
      setPreview(null);
      setFile(null);
      loadHistory();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const openBatch = async (id) => {
    try {
      setPreview(await api.view(id));
      setPreviewPage(1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  // Preview table rows (filtered and paged in the browser)
  const rows = (preview?.rows || []).filter((r) => !showErrorsOnly || r.action === 'error');
  const pageRows = rows.slice((previewPage - 1) * PREVIEW_PAGE, previewPage * PREVIEW_PAGE).map((r) => ({ ...r, id: r.row }));
  const previewPagination = { page: previewPage, totalPages: Math.ceil(rows.length / PREVIEW_PAGE) || 1, total: rows.length };
  const counts = (preview?.rows || []).reduce((acc, r) => ({ ...acc, [r.action]: (acc[r.action] || 0) + 1 }), {});
  const b = preview?.batch;
  const isUpdate = b?.mode === 'update';

  return (
    <div className="space-y-6">
      <h1 className="page-title">{scope === 'admin' ? 'Bulk upload: shared catalogue' : 'Bulk upload: my products'}</h1>

      {/* Step 1 and 2 */}
      <form onSubmit={upload} className="card space-y-4">
        {scope === 'owner' && (
          <Select
            label="What do you want to do?"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            options={[
              { value: 'create', label: 'Add new products' },
              { value: 'update', label: 'Update price and stock only' },
            ]}
          />
        )}
        <div>
          <p className="label">1. Download the template</p>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => download(api.templateUrl, { format: 'csv', mode }, 'template.csv')}>CSV template</Button>
            <Button type="button" variant="secondary" onClick={() => download(api.templateUrl, { format: 'xlsx', mode }, 'template.xlsx')}>Excel template</Button>
            <Button type="button" variant="link" onClick={() => download(api.exportUrl, null, 'export.csv')}>Export current products</Button>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            {mode === 'update'
              ? 'Find products by product_id (from the export) or barcode. Leave a cell empty to keep the current value.'
              : 'unit_code must match a unit (e.g. ea, kg). category must match a category name exactly.'}
          </p>
        </div>
        <div>
          <p className="label">2. Upload your file (.csv or .xlsx, up to 5,000 rows)</p>
          <input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files[0])} />
        </div>
        {mode === 'create' && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} />
            If the barcode already exists, update that product (otherwise it is skipped)
          </label>
        )}
        <Button type="submit" loading={busy === 'upload'}>Upload and check</Button>
      </form>

      {/* Step 3 and 4 */}
      {b && (
        <div className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">3. Preview: {b.fileName}</h2>
              <p className="text-sm text-gray-600">
                {b.totalRows} rows · <span className="text-green-700">{counts.create || 0} new</span> · <span className="text-blue-700">{counts.update || 0} update</span> ·{' '}
                {counts.skip || 0} skip · <span className="text-red-700">{counts.error || 0} errors</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {b.errorRows > 0 && <Button variant="secondary" onClick={() => download(api.errorsUrl(b.id), null, 'errors.csv')}>Download error report</Button>}
              {b.status === 'preview' && (
                <>
                  <Button variant="secondary" onClick={cancel}>Cancel</Button>
                  <Button onClick={doImport} loading={busy === 'import'} disabled={!counts.create && !counts.update}>
                    4. Import {(counts.create || 0) + (counts.update || 0)} rows
                  </Button>
                </>
              )}
              {b.status === 'imported' && <span className="rounded bg-green-100 px-3 py-2 text-sm text-green-800">Imported: {b.createdCount} new, {b.updatedCount} updated, {b.skippedCount} skipped</span>}
              {b.status === 'cancelled' && <span className="rounded bg-gray-100 px-3 py-2 text-sm">Cancelled</span>}
            </div>
          </div>
          {b.errorRows > 0 && b.status === 'preview' && <p className="text-sm text-gray-600">Rows with errors will not be imported. Fix them in your file and upload it again, or import the good rows now.</p>}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showErrorsOnly} onChange={(e) => { setShowErrorsOnly(e.target.checked); setPreviewPage(1); }} /> Show errors only
          </label>
          <Table
            rows={pageRows}
            columns={[
              { key: 'row', title: 'Row' },
              { key: 'action', title: 'Result', render: (r) => <span className={`rounded px-2 py-0.5 text-xs ${ACTION_STYLE[r.action]}`}>{ACTION_LABEL[r.action]}</span> },
              { key: 'name', title: isUpdate ? 'Product' : 'Name', render: (r) => r.values.name || r.values.product_id || '-' },
              { key: 'barcode', title: 'Barcode', render: (r) => r.values.barcode || '-' },
              { key: 'price', title: 'Price', render: (r) => r.values.price || '-' },
              { key: 'stock', title: 'Stock', render: (r) => r.values.stock || '-' },
              { key: 'errors', title: 'Problem', render: (r) => <span className="text-red-700">{r.errors.join('; ')}</span> },
            ]}
          />
          <Pagination pagination={previewPagination} onPage={setPreviewPage} />
        </div>
      )}

      {/* History */}
      <div>
        <h2 className="mb-2 font-semibold">Upload history</h2>
        <Table
          rows={history.items}
          empty="No uploads yet"
          columns={[
            { key: 'createdAt', title: 'Date', render: (h) => new Date(h.createdAt).toLocaleString('en-NZ') },
            { key: 'fileName', title: 'File', render: (h) => <button className="text-brand-700" onClick={() => openBatch(h.id)}>{h.fileName}</button> },
            { key: 'mode', title: 'Type', render: (h) => (h.mode === 'update' ? 'Price / stock update' : 'Add products') },
            { key: 'status', title: 'Status' },
            { key: 'result', title: 'Result', render: (h) => (h.status === 'imported' ? `${h.createdCount} new, ${h.updatedCount} updated` : `${h.validRows} valid, ${h.errorRows} errors`) },
          ]}
        />
        <Pagination pagination={history.pagination} onPage={setHistoryPage} />
      </div>
    </div>
  );
}
