import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../features/auth/AuthProvider'
import { LoginPage } from '../features/auth/LoginPage'
import { RequireAuth, RequireRole } from '../features/auth/RequireAuth'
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

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
            <Route index element={<HomePage />} />
            <Route path="productos" element={<RequireRole rol="PROPIETARIO"><ProductsPage /></RequireRole>} />
            <Route path="proveedores" element={<ProveedoresPage />} />
            <Route path="ofertas" element={<RequireRole rol="PROPIETARIO"><OfertasPage /></RequireRole>} />
            <Route path="pedidos" element={<OrdersPage />} />
            <Route path="reposicion" element={<ReposicionPage />} />
            <Route path="compras" element={<HistorialAbastecimientoPage key="compras" tipo="compras" />} />
            <Route path="recepciones" element={<HistorialAbastecimientoPage key="recepciones" tipo="recepciones" />} />
            <Route path="stock" element={<StockPage />} />
            <Route path="caja" element={<SalesPage />} />
            <Route path="ventas" element={<SalesHistoryPage />} />
            <Route path="desposte" element={<DespostePage />} />
            <Route path="movimientos" element={<MovementsPage />} />
            <Route path="clientes" element={<CustomersPage />} />
            <Route path="reportes" element={<RequireRole rol="PROPIETARIO"><ReportesPage /></RequireRole>} />
            <Route path="usuarios" element={<RequireRole rol="PROPIETARIO"><UsuariosPage /></RequireRole>} />
            <Route path="*" element={<ModulePage title="Página no encontrada" description="Usá el menú para volver a una sección del sistema." />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
