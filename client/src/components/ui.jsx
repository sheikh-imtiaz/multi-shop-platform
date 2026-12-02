// Shared UI parts (Week 1 Day 4): Button, Input, Select, Textarea, Table, Modal, Pagination, Badge
// Keeping them here means every page looks the same and pages stay short.

export function Button({ variant = 'primary', className = '', loading, children, ...props }) {
  // Square corners and uppercase text match the shop theme
  const styles = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 uppercase',
    dark: 'bg-ink-900 text-white hover:bg-black uppercase',
    outline: 'bg-white text-gray-900 border border-gray-300 hover:border-gray-900 uppercase',
    secondary: 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50',
    danger: 'bg-red-700 text-white hover:bg-red-800',
    link: 'text-brand-600 hover:underline px-0 py-0',
  };
  return (
    <button
      className={`inline-flex items-center justify-center rounded-sm px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${styles[variant]} ${className}`}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? 'Please wait...' : children}
    </button>
  );
}

// Label + input + error message in one component
export function Input({ label, error, className = '', ...props }) {
  return (
    <div className={className}>
      {label && <label className="label">{label}</label>}
      <input className="field" {...props} />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function Select({ label, options = [], placeholder, className = '', ...props }) {
  return (
    <div className={className}>
      {label && <label className="label">{label}</label>}
      <select className="field" {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function Textarea({ label, className = '', ...props }) {
  return (
    <div className={className}>
      {label && <label className="label">{label}</label>}
      <textarea className="field" rows={3} {...props} />
    </div>
  );
}

// columns: [{ key, title, render?(row) }]
export function Table({ columns, rows, loading, empty = 'No records found' }) {
  return (
    <div className="overflow-x-auto border border-gray-200 bg-white">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className="px-4 py-3 text-left font-medium text-gray-600">
                {c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {loading && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-6 text-center text-gray-500">
                Loading...
              </td>
            </tr>
          )}
          {!loading && rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="px-4 py-6 text-center text-gray-500">
                {empty}
              </td>
            </tr>
          )}
          {!loading &&
            rows.map((row) => (
              <tr key={row.id} className="hover:bg-gray-50">
                {columns.map((c) => (
                  <td key={c.key} className="px-4 py-3 align-middle">
                    {c.render ? c.render(row) : row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

export function Modal({ open, title, onClose, children, footer }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      {/* stopPropagation: clicking inside the box should not close it */}
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-sm bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="text-xl text-gray-400 hover:text-gray-600" aria-label="Close">
            ×
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, totalPages, total } = pagination;
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-gray-600">
      <span>{total} records</span>
      <div className="flex items-center gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </Button>
        <span>
          Page {page} of {totalPages}
        </span>
        <Button variant="secondary" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

const BADGE = {
  active: 'bg-green-100 text-green-800',
  pending: 'bg-yellow-100 text-yellow-800',
  rejected: 'bg-red-100 text-red-800',
  suspended: 'bg-red-100 text-red-800',
  inactive: 'bg-gray-200 text-gray-700',
};
export function Badge({ value }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[value] || 'bg-gray-100'}`}>{value}</span>;
}

// Simple confirm used before delete actions
export const confirmAction = (text) => window.confirm(text);
