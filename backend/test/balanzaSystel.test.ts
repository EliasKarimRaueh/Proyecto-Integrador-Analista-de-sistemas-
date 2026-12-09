import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  parsearTramaSystel,
  type PuertoSerieLike
} from '../src/services/balanzaSystel.js';
import {
  aplicarTaraBalanza,
  conectarBalanzaSerial,
  configurarFabricaSerialParaPruebas,
  desconectarBalanzaSerial,
  leerPesoBalanza,
  obtenerEstadoBalanza,
  ponerCeroBalanza,
  reiniciarBalanza
} from '../src/services/balanza.js';

class EmuladorComVirtual extends EventEmitter implements PuertoSerieLike {
  isOpen = false;
  escritos: Buffer[] = [];
  private responder: (cmd: Buffer, emitir: (chunk: Buffer) => void) => void;

  constructor(responder: (cmd: Buffer, emitir: (chunk: Buffer) => void) => void) {
    super();
    this.responder = responder;
  }

  open(cb: (err: Error | null) => void): void {
    this.isOpen = true;
    cb(null);
  }

  close(cb: (err: Error | null) => void): void {
    this.isOpen = false;
    this.emit('close');
    cb(null);
  }

  flush(cb: (err: Error | null) => void): void {
    cb(null);
  }

  write(data: Buffer, cb: (err: Error | null | undefined) => void): boolean {
    this.escritos.push(Buffer.from(data));
    cb(null);
    setTimeout(() => {
      if (this.isOpen) {
        this.responder(Buffer.from(data), chunk => {
          if (this.isOpen) this.emit('data', chunk);
        });
      }
    }, 5);
    return true;
  }

  drain(cb: (err: Error | null) => void): void {
    cb(null);
  }
}

test('parsearTramaSystel interpreta Protocolo 1 (Clipse/Croma/Bumer 07 07)', () => {
  const estable = parsearTramaSystel('000018eX', 'SYSTEL_CROMA_0707');
  assert.ok(estable);
  assert.equal(estable.pesoKg, 0.018);
  assert.equal(estable.estable, true);
  assert.equal(estable.negativo, false);
  assert.equal(estable.protocoloDetectado, 'SYSTEL_CROMA_0707');

  const inestable = parsearTramaSystel('002450iX', 'SYSTEL_CROMA_0707');
  assert.ok(inestable);
  assert.equal(inestable.pesoKg, 2.45);
  assert.equal(inestable.estable, false);

  const negativo = parsearTramaSystel('-000250eX', 'SYSTEL_CROMA_0707');
  assert.ok(negativo);
  assert.equal(negativo.pesoKg, -0.25);
  assert.equal(negativo.negativo, true);
  assert.equal(negativo.estable, true);

  // Checksum binario >= 0x80 en byte final
  const checksumBinario = Buffer.from([0x30, 0x30, 0x33, 0x31, 0x32, 0x35, 0x65, 0xb3]);
  const bin = parsearTramaSystel(checksumBinario, 'SYSTEL_CROMA_0707');
  assert.ok(bin);
  assert.equal(bin.pesoKg, 3.125);
  assert.equal(bin.estable, true);
});

test('parsearTramaSystel interpreta Protocolo 2 (Clipse/Croma/Bumer 07)', () => {
  const estable = parsearTramaSystel('00018e', 'SYSTEL_CROMA_07');
  assert.ok(estable);
  assert.equal(estable.pesoKg, 0.018);
  assert.equal(estable.estable, true);
  assert.equal(estable.protocoloDetectado, 'SYSTEL_CROMA_07');

  const inestable = parsearTramaSystel('03750i', 'SYSTEL_CROMA_07');
  assert.ok(inestable);
  assert.equal(inestable.pesoKg, 3.75);
  assert.equal(inestable.estable, false);
});

test('parsearTramaSystel interpreta Protocolo 3 (Passer BA/Z) incluyendo kg, lb, negativo y sobrecarga', () => {
  const kgEstable = parsearTramaSystel('0000900kg0000000e', 'SYSTEL_PASSER');
  assert.ok(kgEstable);
  assert.equal(kgEstable.pesoKg, 0.9);
  assert.equal(kgEstable.estable, true);
  assert.equal(kgEstable.unidadOriginal, 'kg');

  const kgInestable = parsearTramaSystel('0000900kg0000000i', 'SYSTEL_PASSER');
  assert.ok(kgInestable);
  assert.equal(kgInestable.pesoKg, 0.9);
  assert.equal(kgInestable.estable, false);

  const negativo = parsearTramaSystel('-000020kg0000000e', 'SYSTEL_PASSER');
  assert.ok(negativo);
  assert.equal(negativo.pesoKg, -0.02);
  assert.equal(negativo.negativo, true);

  const libras = parsearTramaSystel('0001000lb0000000e', 'SYSTEL_PASSER');
  assert.ok(libras);
  assert.equal(libras.unidadOriginal, 'lb');
  assert.equal(libras.pesoKg, 0.454);

  const sobrecarga = parsearTramaSystel('------kg', 'SYSTEL_PASSER');
  assert.ok(sobrecarga);
  assert.equal(sobrecarga.sobrecarga, true);
  assert.equal(sobrecarga.estable, false);
});

test('flujo completo Systel Croma Protocolo 1 (07 07) por COM virtual con lectura fragmentada y tara', async () => {
  let respuestaActual = '001850eX';
  let puertoMock: EmuladorComVirtual | null = null;

  configurarFabricaSerialParaPruebas(opts => {
    assert.equal(opts.path, 'COM11');
    assert.equal(opts.baudRate, 9600);
    assert.equal(opts.dataBits, 8);
    assert.equal(opts.parity, 'none');
    assert.equal(opts.stopBits, 1);

    puertoMock = new EmuladorComVirtual((cmd, emitir) => {
      assert.deepEqual(cmd, Buffer.from([0x07, 0x07]));
      // Simula trama partida en dos chunks RS-232
      emitir(Buffer.from(respuestaActual.slice(0, 4), 'latin1'));
      setTimeout(() => emitir(Buffer.from(respuestaActual.slice(4), 'latin1')), 10);
    });
    return puertoMock;
  });

  const alConectar = await conectarBalanzaSerial({
    puerto: 'COM11',
    protocolo: 'SYSTEL_CROMA_0707'
  });
  assert.equal(alConectar.modo, 'SERIE_SYSTEL');
  assert.equal(alConectar.conectada, true);
  assert.equal(alConectar.puerto, 'COM11');
  assert.equal(alConectar.peso, 1.85);
  assert.equal(alConectar.estable, true);
  assert.equal(alConectar.tramaCruda, '001850eX');

  // Cambia el peso en el emulador a inestable
  respuestaActual = '003200iX';
  const inestable = await leerPesoBalanza();
  assert.equal(inestable.peso, 3.2);
  assert.equal(inestable.estable, false);

  // Estabiliza y aplica tara sobre una bandeja de 0.200 kg
  respuestaActual = '000200eX';
  const tarada = await aplicarTaraBalanza({});
  assert.equal(tarada.tara, 0.2);
  assert.equal(tarada.peso, 0);

  // Coloca pollo de 2.500 kg sobre la bandeja (bruto 2.700 kg -> neto 2.500 kg)
  respuestaActual = '002700eX';
  const conPollo = await leerPesoBalanza();
  assert.equal(conPollo.pesoBruto, 2.7);
  assert.equal(conPollo.tara, 0.2);
  assert.equal(conPollo.peso, 2.5);
  assert.equal(conPollo.estable, true);

  const desconectada = await desconectarBalanzaSerial();
  assert.equal(desconectada.modo, 'SIMULADO');
  assert.equal(puertoMock!.isOpen, false);
  reiniciarBalanza();
});

test('flujo completo Systel Croma Protocolo 2 (07) y Passer Protocolo 3 (BA / Z)', async () => {
  // Protocolo 2 (07)
  configurarFabricaSerialParaPruebas(opts => {
    assert.equal(opts.baudRate, 9600);
    return new EmuladorComVirtual((cmd, emitir) => {
      assert.deepEqual(cmd, Buffer.from([0x07]));
      emitir(Buffer.from('04125e', 'latin1'));
    });
  });

  const p2 = await conectarBalanzaSerial({ puerto: 'COM11', protocolo: 'SYSTEL_CROMA_07' });
  assert.equal(p2.peso, 4.125);
  assert.equal(p2.estable, true);
  assert.equal(p2.protocolo, 'SYSTEL_CROMA_07');
  await desconectarBalanzaSerial();

  // Protocolo 3 (Passer BA / Z a 115200)
  let pesoPasser = '0000900kg0000000e';
  configurarFabricaSerialParaPruebas(opts => {
    assert.equal(opts.baudRate, 115200);
    return new EmuladorComVirtual((cmd, emitir) => {
      const texto = cmd.toString('ascii');
      if (texto === 'BA') {
        emitir(Buffer.from(pesoPasser, 'ascii'));
      } else if (texto === 'Z') {
        pesoPasser = '0000000kg0000000e';
        emitir(Buffer.from('OK\r', 'ascii'));
      }
    });
  });

  const p3 = await conectarBalanzaSerial({ puerto: 'COM11', protocolo: 'SYSTEL_PASSER' });
  assert.equal(p3.peso, 0.9);
  assert.equal(p3.baudRate, 115200);
  assert.equal(p3.soportaCeroRemoto, true);

  const trasCero = await ponerCeroBalanza();
  assert.equal(trasCero.peso, 0);

  const lecturaPostCero = await leerPesoBalanza();
  assert.equal(lecturaPostCero.peso, 0);

  // Sobrecarga Passer
  pesoPasser = '------kg';
  await assert.rejects(() => leerPesoBalanza(), /sobrecarga/i);

  const estado = await obtenerEstadoBalanza();
  assert.equal(estado.estable, false);
  assert.match(estado.ultimoError ?? '', /sobrecarga/i);

  await desconectarBalanzaSerial();
  reiniciarBalanza();
});

test('conectarBalanzaSerial mantiene puerto abierto con advertencia si el emulador aún no respondió', async () => {
  configurarFabricaSerialParaPruebas(() => new EmuladorComVirtual(() => {
    // Emulador detenido: no responde nada
  }));

  const lectura = await conectarBalanzaSerial({
    puerto: 'COM11',
    protocolo: 'SYSTEL_CROMA_0707',
    timeoutMs: 220
  });

  assert.equal(lectura.modo, 'SERIE_SYSTEL');
  assert.equal(lectura.conectada, true);
  assert.match(lectura.advertencia ?? '', /COM11/);

  await assert.rejects(() => leerPesoBalanza(), /Sin respuesta de la balanza en COM11/);

  await desconectarBalanzaSerial();
  reiniciarBalanza();
});
