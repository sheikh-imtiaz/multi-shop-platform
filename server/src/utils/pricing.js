// Money and stock helpers shared by products, cart and checkout

// Always work with 2-decimal numbers (DECIMAL columns come back from MySQL as strings)
const money = (v) => Math.round(Number(v || 0) * 100) / 100;

// The price the buyer pays: sale price if it is set and lower than the normal price
function effectivePrice(product) {
  const price = money(product.price);
  const sale = product.salePrice === null || product.salePrice === undefined || product.salePrice === '' ? null : money(product.salePrice);
  return sale !== null && sale < price ? sale : price;
}

const isLowStock = (p) => Number(p.stock) <= Number(p.lowStockLevel);

module.exports = { money, effectivePrice, isLowStock };
