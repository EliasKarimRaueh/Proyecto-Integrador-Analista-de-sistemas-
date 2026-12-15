import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OfertasPage } from '../src/features/ofertas/OfertasPage'
import type { Oferta, OfertaConProductos } from '../src/features/ofertas/ofertas'
import type { Product } from '../src/features/products/products'
import { hoyComoFechaInput } from '../src/shared/lib/money'

HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }

const producto: Product = {
  id: '1',
  code: 'POL-001',
  name: 'Suprema',
  category: 'Fresco',
  unit: 'kg',
  description: 'Pollo fresco',
  active: true,
}

const vigente: Oferta = {
  id: '1',
  nombre: 'Fin de semana',
  descripcion: 'Promo del sábado',
  fechaInicio: '2026-09-01T00:00:00.000Z',
  fechaFin: '2026-09-30T00:00:00.000Z',
  vigente: true,
  activo: true,
  fechaBaja: null,
}

const programada: Oferta = {
  id: '2',
  nombre: 'Primavera',
  descripcion: null,
  fechaInicio: '2099-01-01T00:00:00.000Z',
  fechaFin: '2099-01-31T00:00:00.000Z',
  vigente: false,
  activo: true,
  fechaBaja: null,
}

const vencida: Oferta = {
  id: '3',
  nombre: 'Otoño 2025',
  descripcion: null,
  fechaInicio: '2025-09-01T00:00:00.000Z',
  fechaFin: '2025-09-30T00:00:00.000Z',
  vigente: false,
  activo: true,
  fechaBaja: null,
}

function detalleDe(oferta: Oferta): OfertaConProductos {
  return {
    ...oferta,
    productos: [
      {
        productoId: 1,
        codigo: 'POL-001',
        nombre: 'Suprema',
        unidadVenta: 'kg',
        stockActual: 40,
        precioOferta: '3900.00',
        activo: true,
      },
    ],
  }
}

let ofertas: Oferta[]
let fetchMock: ReturnType<typeof vi.fn>

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

beforeEach(() => {
  ofertas = [vigente, programada, vencida].map(oferta => ({ ...oferta }))
  fetchMock = vi.fn(async (input: string | URL | Request, options?: RequestInit) => {
    const path = String(input)
    const method = options?.method ?? 'GET'
    const id = path.split('/').at(-1)
    if (method === 'PUT' && path.endsWith('/reactivar')) {
      const oferta = ofertas.find(o => o.id === path.split('/').at(-2))!
      Object.assign(oferta, JSON.parse(String(options?.body)), { activo: true, vigente: true, fechaBaja: null })
      return json(oferta)
    }

    // El selector de productos del formulario usa el catálogo.
    if (path.startsWith('/api/precios')) return json([{ productoId: 1, precioMinorista: '4500.00', precioMayorista: '4000.00' }])
    if (path.startsWith('/api/productos')) {
      return json([producto])
    }

    if (method === 'DELETE') {
      const objetivo = ofertas.find(oferta => oferta.id === id)
      if (!objetivo) return json({ message: 'Oferta no encontrada.' }, 404)
      objetivo.activo = false
      objetivo.fechaBaja = new Date().toISOString()
      return json(objetivo)
    }

    if (method === 'PUT' || method === 'PATCH') {
      const oferta = ofertas.find(item => item.id === id)
      if (!oferta) return json({ message: 'Oferta no encontrada.' }, 404)
      Object.assign(oferta, JSON.parse(String(options?.body)))
      return json(oferta)
    }

    if (method === 'POST') {
      const body = JSON.parse(String(options?.body)) as Oferta
      const creada = { ...body, id: String(ofertas.length + 1), vigente: true, activo: true, fechaBaja: null }
      ofertas.push(creada)
      return json(creada, 201)
    }

    // El detalle cuelga de /api/ofertas/:id y no devuelve un array.
    if (path !== '/api/ofertas' && !path.startsWith('/api/ofertas?')) {
      const oferta = ofertas.find(item => item.id === id)
      if (oferta) return json(detalleDe(oferta))
    }

    return json(ofertas)
  })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('Listado de ofertas', () => {
  it('copia una oferta vencida con precio y fechas editables sin modificar la original', async () => {
    const user = userEvent.setup(); render(<OfertasPage/> )
    await user.click(await screen.findByRole('button', { name: `Copiar ${vencida.nombre}` }))
    const nombre = await screen.findByLabelText('Nombre de la oferta *')
    expect((nombre as HTMLInputElement).value).toContain('(copia)')
    const precio = screen.getByLabelText('Precio final de la oferta *')
    await user.clear(precio); await user.type(precio, '3500')
    await user.click(screen.getByRole('button', { name: 'Registrar oferta' }))
    await screen.findByText('Oferta copiada correctamente.')
    expect(ofertas.find(o => o.id === '3')?.fechaFin).toBe(vencida.fechaFin)
    const post = fetchMock.mock.calls.find(([, o]) => o?.method === 'POST')!
    expect(JSON.parse(String(post[1]?.body))).toMatchObject({ precioFinal: '3500.00', fechaInicio: hoyComoFechaInput(), productos: [{ productoId: 1, cantidad: 1 }] })
  })
  it('reactiva una oferta vencida cambiando su precio en una sola operación', async () => {
    const user = userEvent.setup(); render(<OfertasPage/> )
    await user.click(await screen.findByRole('button', { name: `Reactivar ${vencida.nombre}` }))
    const precio = await screen.findByLabelText('Precio final de la oferta *')
    await user.clear(precio); await user.type(precio, '3200')
    await user.click(screen.getByRole('button', { name: 'Confirmar reactivación' }))
    await screen.findByText('Oferta reactivada correctamente.')
    const llamada = fetchMock.mock.calls.find(([url, o]) => String(url).endsWith('/3/reactivar') && o?.method === 'PUT')!
    expect(JSON.parse(String(llamada[1]?.body))).toMatchObject({ precioFinal: '3200.00', fechaInicio: hoyComoFechaInput() })
  })
  it('muestra todos los productos disponibles sin recortar el selector a ocho', async () => {
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((input, opciones) => String(input).startsWith('/api/productos') ? Promise.resolve(json(Array.from({ length: 15 }, (_, i) => ({ ...producto, id: String(i + 1), name: `Producto ${i + 1}` })))) : original(input, opciones))
    const user = userEvent.setup(); render(<OfertasPage/> )
    await user.click(await screen.findByRole('button', { name: 'Nueva oferta' }))
    expect(await screen.findByRole('button', { name: 'Agregar Producto 15' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Agregar Producto/ })).toHaveLength(15)
  })
  it('muestra las ofertas con su estado calculado en el frontend', async () => {
    render(<OfertasPage />)
    await screen.findByRole('button', { name: 'Fin de semana' })

    expect(screen.getByRole('button', { name: 'Primavera' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Otoño 2025' })).toBeTruthy()

    const fila = screen.getByRole('button', { name: 'Fin de semana' }).closest('tr')!
    expect(fila.textContent).toContain('Vigente')
    expect(fila.textContent).toContain('30/09/2026')
    await waitFor(() => expect(fila.textContent).toContain('Suprema'))
    expect(fila.textContent).toContain('1 kg')
  })

  it('filtra por estado y por nombre', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await screen.findByRole('button', { name: 'Fin de semana' })

    await user.type(screen.getByRole('textbox', { name: 'Buscar por nombre de la oferta' }), 'primavera')
    expect(screen.getByRole('button', { name: 'Primavera' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Fin de semana' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }))
    await user.selectOptions(screen.getByRole('combobox'), 'vigente')
    expect(screen.getByRole('button', { name: 'Fin de semana' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Primavera' })).toBeNull()
  })

  it('da de baja una oferta con DELETE', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await screen.findByRole('button', { name: 'Fin de semana' })

    await user.click(screen.getByRole('button', { name: 'Dar de baja Fin de semana' }))
    await user.click(await screen.findByRole('button', { name: /Confirmar/i }))

    await waitFor(() => expect(ofertas.find(oferta => oferta.id === '1')?.activo).toBe(false))
    expect(fetchMock).toHaveBeenCalledWith('/api/ofertas/1', expect.objectContaining({ method: 'DELETE' }))
  })

  it('avisa cuando todavía no hay ofertas', async () => {
    ofertas = []
    render(<OfertasPage />)
    expect(await screen.findByText('Todavía no hay ofertas')).toBeTruthy()
  })
})

describe('Alta de oferta', () => {
  it('crea la oferta con cantidades y precio final ingresado directamente', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await user.click(await screen.findByRole('button', { name: 'Nueva oferta' }))

    await user.type(await screen.findByLabelText('Nombre de la oferta *'), 'Finde largo')
    await user.type(screen.getByLabelText(/^Descripción/), 'Tres dias de promo')

    // El selector viene del catálogo, no de una llamada propia.
    await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => String(path).startsWith('/api/productos'))).toBe(true))
    await user.click(await screen.findByRole('button', { name: 'Agregar Suprema' }))
    expect(screen.queryByLabelText('Descuento sobre el subtotal (%)')).toBeNull()
    await user.type(screen.getByLabelText('Precio final de la oferta *'), '3900,50')
    expect(screen.queryByLabelText('Precio de oferta para Suprema')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Registrar oferta' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/ofertas',
      expect.objectContaining({ method: 'POST' })
    ))

    const cuerpo = JSON.parse(fetchMock.mock.calls.find(([path, o]) => String(path) === '/api/ofertas' && (o as RequestInit).method === 'POST')![1].body)
    expect(cuerpo.nombre).toBe('Finde largo')
    expect(cuerpo.descripcion).toBe('Tres dias de promo')
    expect(cuerpo.fechaInicio).toBe(hoyComoFechaInput())
    expect(cuerpo.precioFinal).toBe('3900.50')
    expect(cuerpo.descuentoPorcentaje).toBeUndefined()
    expect(cuerpo.productos).toEqual([{ productoId: 1, cantidad: 1 }])
  })

  it('no deja guardar sin productos ni con precio final inválido', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await user.click(await screen.findByRole('button', { name: 'Nueva oferta' }))

    await user.type(await screen.findByLabelText('Nombre de la oferta *'), 'Sin productos')
    await user.click(screen.getByRole('button', { name: 'Registrar oferta' }))
    expect(screen.getByText('Agregá al menos un producto a la oferta.')).toBeTruthy()

    await user.click(await screen.findByRole('button', { name: 'Agregar Suprema' }))
    await user.type(screen.getByLabelText('Precio final de la oferta *'), '0')
    await user.click(screen.getByRole('button', { name: 'Registrar oferta' }))
    expect(screen.getByText('El precio final de la oferta debe ser mayor a cero.')).toBeTruthy()

    const escrituras = fetchMock.mock.calls.filter(([, o]) => (o as RequestInit | undefined)?.method)
    expect(escrituras).toHaveLength(0)
  })

  it('deja quitar un producto agregado', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await user.click(await screen.findByRole('button', { name: 'Nueva oferta' }))

    await user.click(await screen.findByRole('button', { name: 'Agregar Suprema' }))
    expect(screen.queryByText('Todavía no agregaste productos.')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Quitar Suprema' }))
    expect(screen.getByText('Todavía no agregaste productos.')).toBeTruthy()
  })

  it('bloquea el alta cuando el nombre de la oferta ya existe', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await screen.findByRole('button', { name: 'Fin de semana' })
    await user.click(screen.getByRole('button', { name: 'Nueva oferta' }))

    await user.type(await screen.findByLabelText('Nombre de la oferta *'), 'Fin de semana')
    await user.click(await screen.findByRole('button', { name: 'Agregar Suprema' }))
    await user.type(screen.getByLabelText('Precio final de la oferta *'), '3900')
    await user.click(screen.getByRole('button', { name: 'Registrar oferta' }))

    expect(screen.getByText('Ya existe una oferta con ese nombre.')).toBeTruthy()
    const escrituras = fetchMock.mock.calls.filter(([, o]) => (o as RequestInit | undefined)?.method === 'POST')
    expect(escrituras).toHaveLength(0)
  })

  it('bloquea el guardado cuando el precio final es igual o mayor a la suma de precios base', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await user.click(await screen.findByRole('button', { name: 'Nueva oferta' }))

    await user.type(await screen.findByLabelText('Nombre de la oferta *'), 'Oferta cara')
    await user.click(await screen.findByRole('button', { name: 'Agregar Suprema' }))
    await user.type(screen.getByLabelText('Precio final de la oferta *'), '4500')
    await user.click(screen.getByRole('button', { name: 'Registrar oferta' }))

    expect(screen.getByText('El precio final debe ser menor a la suma de los precios base de los productos.')).toBeTruthy()
    const escrituras = fetchMock.mock.calls.filter(([, o]) => (o as RequestInit | undefined)?.method === 'POST')
    expect(escrituras).toHaveLength(0)
  })
})

describe('Edición y detalle', () => {
  it('carga la oferta y guarda los cambios con PUT', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await user.click(await screen.findByRole('button', { name: 'Editar Primavera' }))

    const nombre = await screen.findByLabelText('Nombre de la oferta *')
    await waitFor(() => expect((nombre as HTMLInputElement).value).toBe('Primavera'))

    await user.clear(nombre)
    await user.type(nombre, 'Primavera 2027')
    const cantidad = screen.getByLabelText('Cantidad en oferta de Suprema')
    await user.clear(cantidad)
    await user.type(cantidad, '2,5')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/ofertas/2',
      expect.objectContaining({ method: 'PUT' })
    ))
    expect(ofertas.find(oferta => oferta.id === '2')?.nombre).toBe('Primavera 2027')
    const llamada = fetchMock.mock.calls.find(([path, options]) => String(path) === '/api/ofertas/2' && options?.method === 'PUT')!
    expect(JSON.parse(llamada[1].body).productos).toEqual([{ productoId: 1, cantidad: 2.5 }])
  })

  it('muestra el detalle con los precios de oferta y avisa al cambiar uno', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await user.click(await screen.findByRole('button', { name: 'Ver Fin de semana' }))

    const dialogo = await screen.findByRole('dialog')
    expect(dialogo.textContent).toContain('Promo del sábado')
    expect(dialogo.textContent).toContain('Vigente')

    const input = screen.getByLabelText('Precio de Suprema')
    expect((input as HTMLInputElement).value).toBe('3900,00')
    await user.clear(input)
    await user.type(input, '3800')
    await user.click(screen.getByRole('button', { name: 'Guardar precio de Suprema' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/ofertas/1/productos/1',
      expect.objectContaining({ method: 'PUT' })
    ))
    const cuerpoPrecio = JSON.parse(fetchMock.mock.calls.filter(([p, o]) => String(p) === '/api/ofertas/1/productos/1' && (o as RequestInit).method === 'PUT').at(-1)![1].body)
    expect(cuerpoPrecio).toEqual({ precioOferta: '3800.00', cantidad: 1 })
    expect(await screen.findByText('Precio de oferta actualizado.')).toBeTruthy()
  })

  it('quita un producto del detalle luego de confirmar', async () => {
    const user = userEvent.setup()
    render(<OfertasPage />)
    await user.click(await screen.findByRole('button', { name: 'Ver Fin de semana' }))

    await user.click(await screen.findByRole('button', { name: 'Quitar Suprema de la oferta' }))
    await user.click(await screen.findByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/ofertas/1/productos/1',
      expect.objectContaining({ method: 'DELETE' })
    ))
    expect(await screen.findByText('Producto quitado de la oferta.')).toBeTruthy()
  })
})

const sesionPrueba = vi.hoisted(() => ({ rol: 'PROPIETARIO' }))
vi.mock('../src/shared/hooks/useAuth', () => ({ useAuth: () => ({ usuario: sesionPrueba }) }))

it('limita las acciones del empleado', async ({ onTestFinished }) => {
  sesionPrueba.rol = 'EMPLEADO'
  onTestFinished(() => { sesionPrueba.rol = 'PROPIETARIO' })
  render(<OfertasPage />)
  await userEvent.click(await screen.findByRole('button', { name: `Ver ${vencida.nombre}` }))
  await screen.findByText('Cerrar detalle')
  expect(screen.queryByRole('button', { name: /Nueva oferta|Editar|Copiar|Reactivar|Dar de baja/ })).toBeNull()
})
