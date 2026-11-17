import { describe, expect, it } from "vitest";
import { coincide, puertoExacto } from "./busqueda";
import { proceso } from "../test/tauri-mock";

const EN_3000 = proceso({ pid: 100, name: "node.exe", ports: [3000] });
const EN_30001 = proceso({ pid: 200, name: "node.exe", ports: [30001] });
const PID_13000 = proceso({ pid: 13000, name: "python.exe", ports: [] });
const LISTA = [EN_3000, EN_30001, PID_13000];

const buscar = (q: string) => LISTA.filter((p) => coincide(p, q)).map((p) => p.pid);

describe("la búsqueda de procesos (T14-08)", () => {
  it("«:3000» encuentra el puerto 3000 y nada más", () => {
    expect(buscar(":3000")).toEqual([100]);
    expect(buscar("  :3000 ")).toEqual([100]);
  });

  it("sin los dos puntos, sigue buscando por trozos en todo", () => {
    expect(buscar("3000")).toEqual([100, 200, 13000]);
  });

  it("los dos puntos con algo que no es un puerto se buscan como texto", () => {
    expect(puertoExacto(":")).toBeNull();
    expect(puertoExacto(":0")).toBeNull();
    expect(puertoExacto(":70000")).toBeNull();
    expect(puertoExacto(":30a")).toBeNull();
    expect(buscar(":")).toEqual([]);
  });

  it("la búsqueda vacía deja pasar todo", () => {
    expect(buscar("")).toEqual([100, 200, 13000]);
  });
});
