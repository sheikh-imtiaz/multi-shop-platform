// All page routes. Pages are grouped by who can open them.
import { Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './routes/ProtectedRoute';
import { Login, Register, VerifyEmail, ForgotPassword, ResetPassword } from './pages/auth/AuthPages';
import { NotFound, StaticPage } from './pages/PublicPages';
import { Home } from './pages/Home';
import { AllProducts, BlogList, BlogPost } from './pages/Browse';
import Homepage from './pages/admin/Homepage';
import Promotions from './pages/owner/Promotions';
import Profile from './pages/Profile';
import { NotificationsPage } from './components/Notifications';
import Users from './pages/admin/Users';
import Shops from './pages/admin/Shops';
import Units from './pages/admin/Units';
import { AdminDashboard, PlatformReport, AdminOrders } from './pages/admin/Platform';
import { Settings, Pages, ActivityLog } from './pages/admin/SiteSettings';
import CategoryManager from './pages/shared/CategoryManager';
import Catalogue from './pages/shared/Catalogue';
import BulkUpload from './pages/shared/BulkUpload';
import MyShop from './pages/owner/MyShop';
import Staff from './pages/owner/Staff';
import Products from './pages/owner/Products';
import { OrdersList, OrderDetail, PrintOrder } from './pages/owner/Orders';
import { ShopDashboard, ShopReports } from './pages/owner/Dashboard';
import { ShopPage, ProductDetail, CartPage } from './pages/shop/Storefront';
import { Checkout, OrderSuccess } from './pages/shop/Checkout';
import Addresses from './pages/buyer/Addresses';
import { MyOrders, MyOrderDetail, TrackOrder } from './pages/buyer/MyOrders';

export default function App() {
  return (
    <Routes>
      {/* Week 9: printable packing slip, without the site header and menu */}
      <Route element={<ProtectedRoute roles={['owner', 'staff']} />}>
        <Route path="/owner/orders/:id/print" element={<PrintOrder />} />
      </Route>

      <Route element={<Layout />}>
        {/* Public */}
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/track" element={<TrackOrder />} />
        <Route path="/page/:slug" element={<StaticPage />} />
        <Route path="/products" element={<AllProducts />} />
        <Route path="/blog" element={<BlogList />} />
        <Route path="/blog/:slug" element={<BlogPost />} />

        {/* Shop, cart and checkout work for guests and buyers */}
        <Route path="/shop/:slug" element={<ShopPage />} />
        <Route path="/shop/:slug/product/:id" element={<ProductDetail />} />
        <Route path="/shop/:slug/cart" element={<CartPage />} />
        <Route path="/shop/:slug/checkout" element={<Checkout />} />
        <Route path="/order-success" element={<OrderSuccess />} />

        {/* Any logged-in user */}
        <Route element={<ProtectedRoute />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/notifications" element={<NotificationsPage />} />
        </Route>

        {/* Buyer */}
        <Route element={<ProtectedRoute roles={['buyer']} />}>
          <Route path="/account/orders" element={<MyOrders />} />
          <Route path="/account/orders/:orderNumber" element={<MyOrderDetail />} />
          <Route path="/account/addresses" element={<Addresses />} />
        </Route>

        {/* Admin */}
        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/shops" element={<Shops />} />
          <Route path="/admin/orders" element={<AdminOrders />} />
          <Route path="/admin/users" element={<Users />} />
          <Route path="/admin/categories" element={<CategoryManager scope="admin" />} />
          <Route path="/admin/catalogue" element={<Catalogue />} />
          <Route path="/admin/bulk" element={<BulkUpload scope="admin" />} />
          <Route path="/admin/units" element={<Units />} />
          <Route path="/admin/reports" element={<PlatformReport />} />
          <Route path="/admin/homepage" element={<Homepage />} />
          <Route path="/admin/pages" element={<Pages />} />
          <Route path="/admin/settings" element={<Settings />} />
          <Route path="/admin/activity" element={<ActivityLog />} />
        </Route>

        {/* Shop owner only */}
        <Route element={<ProtectedRoute roles={['owner']} />}>
          <Route path="/owner" element={<ShopDashboard />} />
          <Route path="/owner/reports" element={<ShopReports />} />
          <Route path="/owner/promotions" element={<Promotions />} />
          <Route path="/owner/shop" element={<MyShop />} />
          <Route path="/owner/staff" element={<Staff />} />
        </Route>

        {/* Shop owner and staff */}
        <Route element={<ProtectedRoute roles={['owner', 'staff']} />}>
          <Route path="/owner/orders" element={<OrdersList />} />
          <Route path="/owner/orders/:id" element={<OrderDetail />} />
          <Route path="/owner/products" element={<Products />} />
          <Route path="/owner/categories" element={<CategoryManager scope="owner" />} />
          <Route path="/owner/catalogue" element={<Catalogue readOnly canAdd />} />
          <Route path="/owner/bulk" element={<BulkUpload scope="owner" />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
