// Login state for the whole app: who is logged in, their shop, and login / logout functions
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi, profileApi } from '../api';
import { tokenStore } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [shop, setShop] = useState(null); // owner / staff shop
  const [loading, setLoading] = useState(true); // true until we know if the user is logged in

  // Load the current user from the server (also used after shop changes)
  const reload = useCallback(async () => {
    if (!tokenStore.access) {
      setUser(null);
      setShop(null);
      return;
    }
    try {
      const data = await profileApi.me();
      setUser(data.user);
      setShop(data.shop);
    } catch {
      tokenStore.clear();
      setUser(null);
      setShop(null);
    }
  }, []);

  // On first page load: check the saved token
  useEffect(() => {
    reload().finally(() => setLoading(false));
  }, [reload]);

  const login = async (email, password) => {
    const res = await authApi.login({ email, password });
    tokenStore.save(res.data);
    await reload();
    return res.data.user;
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      /* ignore: we log out locally anyway */
    }
    tokenStore.clear();
    setUser(null);
    setShop(null);
  };

  return (
    <AuthContext.Provider value={{ user, shop, loading, login, logout, reload, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

// Where each role goes after login
export const homeFor = (role) =>
  ({ admin: '/admin', owner: '/owner', staff: '/owner/orders', buyer: '/' })[role] || '/';
