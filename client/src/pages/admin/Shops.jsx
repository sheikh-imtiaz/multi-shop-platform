// Week 3 Day 13 - Admin shop list with approve, reject, suspend, delete (S3)
import { useCallback, useEffect, useState } from 'react';
import { adminShopsApi } from '../../api';
import { assetUrl, errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Badge, Button, Input, Modal, Pagination, Select, Table, Textarea, confirmAction } from '../../components/ui';

const STATUS_OPTIONS = ['pending', 'active', 'rejected', 'suspended'].map((s) => ({ value: s, label: s }));

export default function Shops() {
  const toast = useToast();
  // Start with pending shops: these need the admin's action first
  const [filters, setFilters] = useState({ q: '', status: 'pending', page: 1 });
  const [data, setData] = useState({ items: [], pagination: null });
  const [loading, setLoading] = useState(true);
  const [rejecting, setRejecting] = useState(null); // shop being rejected
  const [reason, setReason] = useState('');
  const [viewing, setViewing] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    adminShopsApi
      .list(filters)
      .then(setData)
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    try {
      const res = await fn();
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const submitReject = async (e) => {
    e.preventDefault();
    await run(() => adminShopsApi.reject(rejecting.id, reason));
    setRejecting(null);
    setReason('');
  };

  const columns = [
    { key: 'name', title: 'Shop', render: (s) => <button className="font-medium text-brand-700" onClick={() => setViewing(s)}>{s.name}</button> },
    { key: 'slug', title: 'URL', render: (s) => <span className="text-gray-500">/shop/{s.slug}</span> },
    { key: 'owner', title: 'Owner', render: (s) => s.owner?.email },
    { key: 'status', title: 'Status', render: (s) => <Badge value={s.status} /> },
    {
      key: 'actions',
      title: '',
      render: (s) => (
        <div className="flex gap-3">
          {s.status !== 'active' && <Button variant="link" onClick={() => run(() => adminShopsApi.approve(s.id))}>Approve</Button>}
          {s.status === 'pending' && <Button variant="link" className="text-orange-600" onClick={() => setRejecting(s)}>Reject</Button>}
          {s.status === 'active' && (
            <Button variant="link" className="text-orange-600" onClick={() => confirmAction(`Suspend ${s.name}?`) && run(() => adminShopsApi.suspend(s.id))}>
              Suspend
            </Button>
          )}
          <Button variant="link" className="text-red-600" onClick={() => confirmAction(`Delete ${s.name}?`) && run(() => adminShopsApi.remove(s.id))}>
            Delete
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <h1 className="page-title">Shops</h1>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Input placeholder="Search shop name" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
        <Select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })} placeholder="All status" options={STATUS_OPTIONS} />
      </div>
      <Table columns={columns} rows={data.items} loading={loading} />
      <Pagination pagination={data.pagination} onPage={(page) => setFilters({ ...filters, page })} />

      <Modal open={!!rejecting} title={`Reject ${rejecting?.name || ''}`} onClose={() => setRejecting(null)}>
        <form onSubmit={submitReject} className="space-y-3">
          <Textarea label="Reason (sent to the owner)" required value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button type="submit" variant="danger">Reject shop</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!viewing} title={viewing?.name} onClose={() => setViewing(null)}>
        {viewing && (
          <div className="space-y-2 text-sm">
            {viewing.logo && <img src={assetUrl(viewing.logo)} alt="" className="h-16 w-16 rounded object-cover" />}
            <p><b>Owner:</b> {viewing.owner?.name} ({viewing.owner?.email})</p>
            <p><b>Address:</b> {viewing.address || '-'}</p>
            <p><b>Phone:</b> {viewing.phone || '-'}</p>
            <p><b>Pickup:</b> {viewing.pickupEnabled ? 'Yes' : 'No'} · <b>Delivery:</b> {viewing.deliveryEnabled ? `Yes ($${viewing.deliveryFee})` : 'No'}</p>
            {viewing.rejectReason && <p className="text-red-600"><b>Reject reason:</b> {viewing.rejectReason}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
