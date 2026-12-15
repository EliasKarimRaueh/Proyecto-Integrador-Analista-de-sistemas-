import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { DespostePage } from '../src/features/stock/DespostePage'
import { SalesPage } from '../src/features/sales/SalesPage'
import { StockPage } from '../src/features/stock/StockPage'
import { calcularRendimientoEstimado } from '../src/features/stock/rendimientoPollo'
import { parsearTramaBalanza, reiniciarBalanzaLocal } from '../src/shared/services/balanza'
import type { StockProducto } from '../src/shared/services/operaciones'

HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open')
}

let stock: StockProducto[]
let pesoBalanzaActual = 2.45
let taraBalanzaActual = 0
let modoBalanzaActual: 'SIMULADA' | 'SERIE_SYSTEL' = 'SIMULADA'
let estableBalanzaActual = true
let puertoBalanzaActual = 'COM1 (Kretz / Systel)'
let protocoloBalanzaActual = 'SYSTEL_CROMA_0707'
let fetchMock: ReturnType<typeof vi.fn>

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

function respuesta(path: string, options?: RequestInit) {
  const url = new URL(path, 'http://localhost')
  const method = options?.method ?? 'GET'
  const b = options?.body ? JSON.parse(String(options.body)) : undefined

  if (url.pathname === '/api/balanza/estado' && method === 'GET') {
    return json({
      peso: Math.max(0, Number((pesoBalanzaActual - taraBalanzaActual).toFixed(3))),
      pesoBruto: pesoBalanzaActual,
      tara: taraBalanzaActual,
      unidad: 'kg',
      estable: estableBalanzaActual,
      modo: modoBalanzaActual,
      conectada: true,
      puerto: puertoBalanzaActual,
      baudRate: protocoloBalanzaActual === 'SYSTEL_PASSER' ? 115200 : 9600,
      protocolo: protocoloBalanzaActual,
      timestamp: '2026-11-30T15:00:00Z',
    })
  }
  if (url.pathname === '/api/balanza/puertos' && method === 'GET') {
    return json({
      puertos: [
        { path: 'COM10', friendlyName: 'com0com - serial port emulator (COM10)', manufacturer: 'com0com', serialNumber: null, pnpId: 'CNCA0', esVirtual: true },
        { path: 'COM11', friendlyName: 'com0com - serial port emulator (COM11)', manufacturer: 'com0com', serialNumber: null, pnpId: 'CNCB0', esVirtual: true },
      ],
      protocolos: [
        { id: 'SYSTEL_CROMA_0707', nombre: 'Protocolo 1 - Systel Croma / Clipse / Bumer (07 07)', descripcion: '', baudRateDefecto: 9600, comandoHex: '07 07', soportaCeroRemoto: false },
        { id: 'SYSTEL_CROMA_07', nombre: 'Protocolo 2 - Systel Croma / Clipse / Bumer (07)', descripcion: '', baudRateDefecto: 9600, comandoHex: '07', soportaCeroRemoto: false },
        { id: 'SYSTEL_PASSER', nombre: 'Protocolo 3 - Systel Passer (BA / Z · 115200)', descripcion: '', baudRateDefecto: 115200, comandoHex: '42 41 (BA)', soportaCeroRemoto: true },
      ],
      conexionActual: {
        conectada: modoBalanzaActual === 'SERIE_SYSTEL',
        puerto: puertoBalanzaActual,
        protocolo: protocoloBalanzaActual,
        baudRate: 9600,
        modo: modoBalanzaActual,
      },
    })
  }
  if (url.pathname === '/api/balanza/conectar' && method === 'POST') {
    modoBalanzaActual = 'SERIE_SYSTEL'
    puertoBalanzaActual = String(b.puerto)
    protocoloBalanzaActual = String(b.protocolo ?? 'SYSTEL_CROMA_0707')
    return json({
      peso: Math.max(0, Number((pesoBalanzaActual - taraBalanzaActual).toFixed(3))),
      pesoBruto: pesoBalanzaActual,
      tara: taraBalanzaActual,
      unidad: 'kg',
      estable: estableBalanzaActual,
      modo: modoBalanzaActual,
      conectada: true,
      puerto: puertoBalanzaActual,
      baudRate: protocoloBalanzaActual === 'SYSTEL_PASSER' ? 115200 : 9600,
      protocolo: protocoloBalanzaActual,
      tramaCruda: '002450eX',
      timestamp: '2026-11-30T15:00:00Z',
    })
  }
  if (url.pathname === '/api/balanza/desconectar' && method === 'POST') {
    modoBalanzaActual = 'SIMULADA'
    return json({
      peso: Math.max(0, Number((pesoBalanzaActual - taraBalanzaActual).toFixed(3))),
      pesoBruto: pesoBalanzaActual,
      tara: taraBalanzaActual,
      unidad: 'kg',
      estable: true,
      modo: 'SIMULADA',
      conectada: true,
      puerto: puertoBalanzaActual,
      timestamp: '2026-11-30T15:00:00Z',
    })
  }
  if (url.pathname === '/api/balanza/peso' && method === 'GET') {
    return json({
      peso: Math.max(0, Number((pesoBalanzaActual - taraBalanzaActual).toFixed(3))),
      pesoBruto: pesoBalanzaActual,
      tara: taraBalanzaActual,
      unidad: 'kg',
      estable: estableBalanzaActual,
      modo: modoBalanzaActual,
      conectada: true,
      puerto: puertoBalanzaActual,
      baudRate: protocoloBalanzaActual === 'SYSTEL_PASSER' ? 115200 : 9600,
      protocolo: protocoloBalanzaActual,
      timestamp: '2026-11-30T15:00:00Z',
    })
  }
  if (url.pathname === '/api/balanza/simular' && method === 'POST') {
    pesoBalanzaActual = Number(b.pesoBruto)
    if (b.tara !== undefined) taraBalanzaActual = Number(b.tara)
    return json({
      peso: Math.max(0, Number((pesoBalanzaActual - taraBalanzaActual).toFixed(3))),
      pesoBruto: pesoBalanzaActual,
      tara: taraBalanzaActual,
      unidad: 'kg',
      estable: b.estable ?? true,
      modo: 'SIMULADA',
      conectada: true,
      puerto: 'COM1 (Kretz / Systel)',
      timestamp: '2026-11-30T15:00:00Z',
    })
  }
  if (url.pathname === '/api/balanza/tara' && method === 'POST') {
    taraBalanzaActual = Number(b?.tara ?? 0)
    return json({
      peso: Math.max(0, Number((pesoBalanzaActual - taraBalanzaActual).toFixed(3))),
      pesoBruto: pesoBalanzaActual,
      tara: taraBalanzaActual,
      unidad: 'kg',
      estable: true,
      modo: 'SIMULADA',
      conectada: true,
      puerto: 'COM1 (Kretz / Systel)',
      timestamp: '2026-11-30T15:00:00Z',
    })
  }
  if (url.pathname === '/api/stock' && method === 'GET') return json(stock)
  if (url.pathname === '/api/ventas/categorias') return json([{ id: 1, nombre: 'Fresco' }])
  if (url.pathname === '/api/ventas/productos') {
    return json({
      rows: stock.filter(p =>
        `${p.nombre} ${p.codigo}`.toLowerCase().includes((url.searchParams.get('q') ?? '').toLowerCase()),
      ),
      count: stock.length,
    })
  }
  if (url.pathname === '/api/precios') {
    return json(
      stock.map(p => ({
        id: String(p.id),
        productoId: p.id,
        precioMinorista: '1000.00',
        precioMayorista: '850.00',
        activo: true,
        vigente: true,
        fechaDesde: '2026-01-01',
        fechaHasta: null,
        fechaBaja: null,
      })),
    )
  }
  if (url.pathname === '/api/ofertas') return json([])
  if (url.pathname === '/api/ventas/cotizacion' || (url.pathname === '/api/ventas' && method === 'POST')) {
    const detalles = b.detalles.map((d: { productoId?: number; cantidad: number; tipoPrecio: string }) => {
      const prod = stock.find(p => p.id === d.productoId)!
      const precio = d.tipoPrecio === 'MAYORISTA' ? 850 : 1000
      return {
        ...d,
        nombre: prod.nombre,
        importeUnitario: precio.toFixed(2),
        subtotal: (d.cantidad * precio).toFixed(2),
      }
    })
    const total = detalles.reduce((sum: number, d: { subtotal: string }) => sum + Number(d.subtotal), 0).toFixed(2)
    return json(
      url.pathname.includes('cotizacion')
        ? { total, detalles }
        : { venta: { id: 456, total, fechaHora: '2026-11-30T15:00:00Z' }, detalles },
      url.pathname.includes('cotizacion') ? 200 : 201,
    )
  }
  if (url.pathname === '/api/stock/fraccionamientos' && method === 'POST') {
    return json({ operacionId: '11111111-2222-3333-4444-555555555555', merma: b.merma, movimientos: [] }, 201)
  }
  if (url.pathname === '/api/stock/movimientos' && method === 'POST') {
    const p = stock.find(item => item.id === b.productoId)!
    const inicial = p.stockActual
    p.stockActual = p.stockActual - b.cantMovimiento
    return json({ id: 99, productoId: p.id, cantInicial: inicial, cantFinal: p.stockActual, motivo: b.motivo }, 201)
  }
  return json({ message: `Ruta no contemplada: ${url.pathname}` }, 404)
}

beforeEach(() => {
  stock = [
    { id: 1, codigo: 'POL-001', nombre: 'Pollo entero', unidadVenta: 'KILOS', stockActual: 50, stockMinimo: 10, margenStock: 0, estado: 'Normal' },
    { id: 2, codigo: 'PAT-001', nombre: 'Pata-muslo', unidadVenta: 'KILOS', stockActual: 15, stockMinimo: 5, margenStock: 0, estado: 'Normal' },
    { id: 3, codigo: 'SUP-001', nombre: 'Suprema', unidadVenta: 'KILOS', stockActual: 12, stockMinimo: 5, margenStock: 0, estado: 'Normal' },
    { id: 4, codigo: 'ALI-001', nombre: 'Alitas', unidadVenta: 'KILOS', stockActual: 8, stockMinimo: 3, margenStock: 0, estado: 'Normal' },
    { id: 5, codigo: 'MEN-001', nombre: 'Menudos', unidadVenta: 'KILOS', stockActual: 6, stockMinimo: 3, margenStock: 0, estado: 'Normal' },
  ]
  pesoBalanzaActual = 2.45
  taraBalanzaActual = 0
  modoBalanzaActual = 'SIMULADA'
  estableBalanzaActual = true
  puertoBalanzaActual = 'COM1 (Kretz / Systel)'
  protocoloBalanzaActual = 'SYSTEL_CROMA_0707'
  reiniciarBalanzaLocal(2.45)
  fetchMock = vi.fn((path, options) => Promise.resolve(respuesta(String(path), options)))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const mount = (component: React.ReactNode) => render(<MemoryRouter>{component}</MemoryRouter>)
const calls = (path: string) =>
  fetchMock.mock.calls.filter(
    ([url, options]) => new URL(String(url), 'http://localhost').pathname === path && options?.method === 'POST',
  )

describe('Sprint 6 · US 43: Autocompletado editable de pesos estimados en fraccionamiento', () => {
  it('calcula las proporciones estándar del pollo entero (38% pata-muslo, 32% suprema, 10% alitas, 15% menudo, 5% merma)', () => {
    const resultado = calcularRendimientoEstimado(10, stock, 1)
    expect(resultado.derivados).toHaveLength(4)
    expect(resultado.derivados.map(d => ({ nombre: d.nombre, kilos: d.kilos }))).toEqual([
      { nombre: 'Pata-muslo', kilos: 3.8 },
      { nombre: 'Suprema', kilos: 3.2 },
      { nombre: 'Alitas', kilos: 1 },
      { nombre: 'Menudos', kilos: 1.5 },
    ])
    expect(resultado.mermaKg).toBe(0.5)
  })

  it('autocompleta los cortes derivados al ingresar kilos o unidades y permite editar cada valor antes de registrar', async () => {
    const user = userEvent.setup()
    mount(<DespostePage />)

    await user.selectOptions(await screen.findByLabelText('Producto'), '1')
    const unidadesInput = screen.getByLabelText(/Unidades de pollo entero/i)
    await user.type(unidadesInput, '4')

    // 4 pollos x 2,5 kg = 10 kg en origen
    expect((screen.getByLabelText('Kilos a fraccionar') as HTMLInputElement).value).toBe('10')

    // Verifica que se hayan autocompletado los 4 cortes y la merma del 5%
    expect((screen.getByLabelText('Kilos del derivado 1') as HTMLInputElement).value).toBe('3,8')
    expect((screen.getByLabelText('Kilos del derivado 2') as HTMLInputElement).value).toBe('3,2')
    expect((screen.getByLabelText('Kilos del derivado 3') as HTMLInputElement).value).toBe('1')
    expect((screen.getByLabelText('Kilos del derivado 4') as HTMLInputElement).value).toBe('1,5')
    expect((screen.getByLabelText('Merma (kg)') as HTMLInputElement).value).toBe('0,5')

    // El operador modifica manualmente Suprema tras el pesaje real (de 3,2 a 3,1 kg) y ajusta la merma
    const supremaInput = screen.getByLabelText('Kilos del derivado 2')
    await user.clear(supremaInput)
    await user.type(supremaInput, '3,1')
    await user.click(screen.getByRole('button', { name: 'Ajustar merma con diferencia' }))
    expect((screen.getByLabelText('Merma (kg)') as HTMLInputElement).value).toBe('0,6')

    await user.type(screen.getByLabelText('Motivo obligatorio'), 'Fraccionamiento con rendimiento estimado')
    await user.click(screen.getByRole('button', { name: 'Revisar y registrar' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar desposte' }))

    expect(await screen.findByText('Desposte registrado y existencias actualizadas.')).toBeTruthy()
    expect(calls('/api/stock/fraccionamientos')).toHaveLength(1)
    expect(JSON.parse(calls('/api/stock/fraccionamientos')[0][1].body)).toEqual({
      productoOrigenId: 1,
      cantidadOrigen: 10,
      derivados: [
        { productoId: 2, cantidad: 3.8 },
        { productoId: 3, cantidad: 3.1 },
        { productoId: 4, cantidad: 1 },
        { productoId: 5, cantidad: 1.5 },
      ],
      merma: 0.6,
      motivo: 'Fraccionamiento con rendimiento estimado',
    })
  })

  it('autocompleta al ingresar kilos directamente y permite capturar pesajes reales de balanza en cada corte', async () => {
    const user = userEvent.setup()
    mount(<DespostePage />)

    await user.selectOptions(await screen.findByLabelText('Producto'), '1')
    await user.type(screen.getByLabelText('Kilos a fraccionar'), '20')

    // 20 kg: Pata-muslo 7,6 kg (38%), Suprema 6,4 kg (32%), Alitas 2 kg (10%), Menudos 3 kg (15%), Merma 1 kg (5%)
    expect((screen.getByLabelText('Kilos del derivado 1') as HTMLInputElement).value).toBe('7,6')
    expect((screen.getByLabelText('Kilos del derivado 2') as HTMLInputElement).value).toBe('6,4')
    expect((screen.getByLabelText('Kilos del derivado 3') as HTMLInputElement).value).toBe('2')
    expect((screen.getByLabelText('Kilos del derivado 4') as HTMLInputElement).value).toBe('3')
    expect((screen.getByLabelText('Merma (kg)') as HTMLInputElement).value).toBe('1')

    // Capturamos desde la balanza el peso real del derivado 1 (Pata-muslo)
    pesoBalanzaActual = 7.5
    await user.click(screen.getByRole('button', { name: 'Capturar peso de derivado 1 desde balanza' }))
    expect((screen.getByLabelText('Kilos del derivado 1') as HTMLInputElement).value).toBe('7,5')
  })
})

describe('Sprint 6 · US 44: Integración con Balanza Comercial', () => {
  it('interpreta tramas ASCII estándar y protocolos Systel Croma (07 07 / 07) y Passer (BA)', () => {
    expect(parsearTramaBalanza('ST,GS,+002.450kg\r\n')).toEqual({ peso: 2.45, estable: true })
    expect(parsearTramaBalanza('US,NT,+001.125kg\r\n')).toEqual({ peso: 1.125, estable: false })
    expect(parsearTramaBalanza('000018eX')).toEqual({ peso: 0.018, estable: true })
    expect(parsearTramaBalanza('002450iX')).toEqual({ peso: 2.45, estable: false })
    expect(parsearTramaBalanza('00018e')).toEqual({ peso: 0.018, estable: true })
    expect(parsearTramaBalanza('0000900kg0000000e')).toEqual({ peso: 0.9, estable: true })
    expect(parsearTramaBalanza('0000900kg0000000i')).toEqual({ peso: 0.9, estable: false })
    expect(parsearTramaBalanza('------kg')).toBeNull()
  })

  it('conecta balanza Systel Croma en puerto COM virtual desde Desposte y permite capturar y sumar pesajes', async () => {
    pesoBalanzaActual = 10
    const user = userEvent.setup()
    mount(<DespostePage />)

    await user.selectOptions(await screen.findByLabelText('Producto'), '1')
    await user.click(screen.getByRole('button', { name: /Conectar Balanza/i }))
    await user.click(await screen.findByRole('button', { name: 'Conectar Systel' }))

    expect(await screen.findByText('SYSTEL COM')).toBeTruthy()
    expect((await screen.findByTestId('visor-balanza')).textContent).toContain('10 kg')

    await user.click(screen.getByRole('button', { name: /Usar peso en origen/i }))
    expect((screen.getByLabelText('Kilos a fraccionar') as HTMLInputElement).value).toBe('10')

    // Captura 2 kg en el derivado 1 y luego suma otra bandeja de 1,8 kg desde la balanza
    pesoBalanzaActual = 2
    await user.click(screen.getByRole('button', { name: 'Capturar peso de derivado 1 desde balanza' }))
    expect((screen.getByLabelText('Kilos del derivado 1') as HTMLInputElement).value).toBe('2')

    pesoBalanzaActual = 1.8
    await user.click(screen.getByRole('button', { name: 'Sumar peso de balanza a derivado 1' }))
    expect((screen.getByLabelText('Kilos del derivado 1') as HTMLInputElement).value).toBe('3,8')
  })

  it('bloquea la captura en Caja y mostrador cuando la balanza Systel COM reporta peso INESTABLE', async () => {
    modoBalanzaActual = 'SERIE_SYSTEL'
    puertoBalanzaActual = 'COM11'
    pesoBalanzaActual = 1.75
    estableBalanzaActual = false

    const user = userEvent.setup()
    mount(<SalesPage />)

    await user.click(await screen.findByRole('button', { name: /Pollo entero/ }))
    await user.click(screen.getByRole('button', { name: /Capturar peso de balanza/i }))

    expect(await screen.findByText(/Esperá a que marque ESTABLE para capturar/i)).toBeTruthy()
    // Conserva la cantidad anterior ('1') sin sobrescribir con un pesaje inestable
    expect((screen.getByLabelText('Cantidad de Pollo entero') as HTMLInputElement).value).toBe('1')

    // Cuando estabiliza, captura el peso real correctamente
    estableBalanzaActual = true
    await user.click(screen.getByRole('button', { name: /Capturar peso de balanza/i }))
    expect((screen.getByLabelText('Cantidad de Pollo entero') as HTMLInputElement).value).toBe('1,75')
  })

  it('captura el peso desde la balanza en Caja y mostrador y cobra el pesaje real', async () => {
    const user = userEvent.setup()
    mount(<SalesPage />)

    // Simulamos colocar 3,25 kg en el plato de la balanza
    const platoInput = await screen.findByLabelText('Peso a simular en plato (kg)')
    await user.clear(platoInput)
    await user.type(platoInput, '3,25')
    await user.click(screen.getByRole('button', { name: 'Simular peso en plato' }))
    expect((await screen.findByTestId('visor-balanza')).textContent).toContain('3,25 kg')

    // Agregamos Pollo entero al carrito y capturamos el peso desde la balanza
    await user.click(await screen.findByRole('button', { name: /Pollo entero/ }))
    await user.click(screen.getByRole('button', { name: /Capturar peso de balanza/i }))

    expect((screen.getByLabelText('Cantidad de Pollo entero') as HTMLInputElement).value).toBe('3,25')

    const confirmar = screen.getByRole('button', { name: 'Confirmar venta' })
    await waitFor(() => expect((confirmar as HTMLButtonElement).disabled).toBe(false))
    await user.click(confirmar)
    await user.click(screen.getByRole('button', { name: 'Registrar venta' }))

    expect(await screen.findByText('Venta #456 registrada. El stock ya está actualizado.')).toBeTruthy()
    const payload = JSON.parse(calls('/api/ventas')[0][1].body)
    expect(payload.detalles).toEqual([{ productoId: 1, cantidad: 3.25, tipoPrecio: 'MINORISTA' }])
  })

  it('captura el peso desde la balanza en Control de Mermas (Inventario)', async () => {
    pesoBalanzaActual = 0.75
    reiniciarBalanzaLocal(0.75)

    const user = userEvent.setup()
    mount(<StockPage />)

    await screen.findByText('Pollo entero')
    await user.click(screen.getAllByRole('button', { name: 'Registrar movimiento' })[0])

    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Tipo de movimiento'), 'MERMA')
    await user.click(within(dialog).getByRole('button', { name: /Capturar peso de balanza/i }))

    expect((within(dialog).getByLabelText('Cantidad (kg)') as HTMLInputElement).value).toBe('0,75')

    await user.type(within(dialog).getByLabelText('Motivo obligatorio'), 'Merma pesada en balanza')
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Movimiento registrado y stock actualizado.')).toBeTruthy()
    expect(JSON.parse(calls('/api/stock/movimientos')[0][1].body)).toMatchObject({
      productoId: 1,
      tipo: 'MERMA',
      cantMovimiento: 0.75,
      motivo: 'Merma pesada en balanza',
    })
  })
})

vi.mock('../src/shared/hooks/useAuth', () => ({ useAuth: () => ({ usuario: { rol: 'PROPIETARIO' } }) }))
