import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from '../features/auth/AuthProvider'
import { AuthCallbackPage } from '../features/auth/AuthCallbackPage'
import { LoginPage } from '../features/auth/LoginPage'
import { RecuperarPasswordPage } from '../features/auth/RecuperarPasswordPage'
import { RequireAuth, RequireRole } from '../features/auth/RequireAuth'
import { RestablecerPasswordPage } from '../features/auth/RestablecerPasswordPage'
import { parsearParametrosSupabase } from '../shared/services/auth'
import { UsuariosPage } from '../features/usuarios/UsuariosPage'
import { AppLayout } from '../shared/components/AppLayout'
import { HomePage } from '../features/home/HomePage'
import { ProductsPage } from '../features/products/ProductsPage'
import { OfertasPage } from '../features/ofertas/OfertasPage'
import { OrdersPage } from '../features/orders/OrdersPage'
import { StockPage } from '../features/stock/StockPage'
import { CustomersPage } from '../features/customers/CustomersPage'
import { ModulePage } from '../shared/components/ModulePage'
import { SalesPage } from '../features/sales/SalesPage'
import { SalesHistoryPage } from '../features/sales/SalesHistoryPage'
import { DespostePage } from '../features/stock/DespostePage'
import { MovementsPage } from '../features/stock/MovementsPage'
import { ProveedoresPage } from '../features/proveedores/ProveedoresPage'
import { ReposicionPage } from '../features/abastecimiento/ReposicionPage'
import { HistorialAbastecimientoPage } from '../features/abastecimiento/HistorialAbastecimientoPage'
import { ReportesPage } from '../features/reportes/ReportesPage'

function SupabaseHashRedirect({ children }: { children: ReactNode }) {
  const location = useLocation()
  if ((location.pathname === '/' || location.pathname === '/login') &&
      (location.hash.includes('access_token=') || location.hash.includes('error='))) {
    const params = parsearParametrosSupabase(location.hash, '')
    if (params.type === 'recovery' || params.errorCode === 'otp_expired') {
      return <Navigate to={`/restablecer-contrasena${location.hash}`} replace />
    }
    return <Navigate to={`/auth/callback${location.hash}`} replace />
  }
  return children
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SupabaseHashRedirect>
          <Routes>
            <Route path="login" element={<LoginPage />} />
            <Route path="recuperar-contrasena" element={<RecuperarPasswordPage />} />
            <Route path="restablecer-contrasena" element={<RestablecerPasswordPage />} />
            <Route path="auth/callback" element={<AuthCallbackPage />} />
            <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
              <Route index element={<HomePage />} />
              <Route path="productos" element={<ProductsPage />} />
              <Route path="proveedores" element={<RequireRole rol="PROPIETARIO"><ProveedoresPage /></RequireRole>} />
              <Route path="ofertas" element={<OfertasPage />} />
              <Route path="pedidos" element={<OrdersPage />} />
              <Route path="reposicion" element={<ReposicionPage />} />
              <Route path="compras" element={<HistorialAbastecimientoPage key="compras" tipo="compras" />} />
              <Route path="recepciones" element={<HistorialAbastecimientoPage key="recepciones" tipo="recepciones" />} />
              <Route path="stock" element={<StockPage />} />
              <Route path="caja" element={<SalesPage />} />
              <Route path="ventas" element={<SalesHistoryPage />} />
              <Route path="desposte" element={<DespostePage />} />
              <Route path="movimientos" element={<RequireRole rol="PROPIETARIO"><MovementsPage /></RequireRole>} />
              <Route path="clientes" element={<CustomersPage />} />
              <Route path="reportes" element={<RequireRole rol="PROPIETARIO"><ReportesPage /></RequireRole>} />
              <Route path="usuarios" element={<RequireRole rol="PROPIETARIO"><UsuariosPage /></RequireRole>} />
              <Route path="*" element={<ModulePage title="Página no encontrada" description="Usá el menú para volver a una sección del sistema." />} />
            </Route>
          </Routes>
        </SupabaseHashRedirect>
      </AuthProvider>
    </BrowserRouter>
  )
}
