// Week 2 Days 9-10 - View / edit profile, change password, delete account (S1)
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authApi, profileApi } from '../api';
import { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Button, Input, confirmAction } from '../components/ui';
import { passwordProblem } from './auth/AuthPages';

export default function Profile() {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: user.name || '', phone: user.phone || '', address: user.address || '', notifyEmail: user.notifyEmail !== false });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState('');

  const saveProfile = async (e) => {
    e.preventDefault();
    setBusy('profile');
    try {
      const res = await profileApi.update(form);
      setUser(res.data.user);
      toast.success('Profile saved');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (passwordProblem(pw.newPassword)) return toast.error(passwordProblem(pw.newPassword));
    setBusy('pw');
    try {
      await authApi.changePassword(pw);
      setPw({ currentPassword: '', newPassword: '' });
      toast.success('Password changed');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy('');
    }
  };

  const deleteAccount = async () => {
    if (!confirmAction('Delete your account? This cannot be undone.')) return;
    try {
      await profileApi.remove();
      await logout();
      navigate('/');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="page-title">My profile</h1>

      <form onSubmit={saveProfile} className="card space-y-4">
        <p className="text-sm text-gray-500">
          {user.email} · {user.role}
        </p>
        <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Input label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        {/* Week 10: notification settings */}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.notifyEmail} onChange={(e) => setForm({ ...form, notifyEmail: e.target.checked })} />
          {user.role === 'buyer' ? 'Email me when my order status changes' : 'Email me about new orders'}
        </label>
        <Button type="submit" loading={busy === 'profile'}>Save profile</Button>
      </form>

      <form onSubmit={changePassword} className="card space-y-4">
        <h2 className="font-semibold">Change password</h2>
        <Input label="Current password" type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
        <Input label="New password" type="password" required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
        <Button type="submit" loading={busy === 'pw'}>Change password</Button>
      </form>

      {user.role === 'buyer' && (
        <div className="card">
          <h2 className="mb-2 font-semibold text-red-700">Delete account</h2>
          <p className="mb-3 text-sm text-gray-600">Your order history stays with the shops for their records.</p>
          <Button variant="danger" onClick={deleteAccount}>Delete my account</Button>
        </div>
      )}
    </div>
  );
}
