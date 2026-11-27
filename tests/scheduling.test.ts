import { describe, expect, it } from "vitest";
import { computeSlots, pickVaried, uniqueStarts, type EngineInput } from "../src/scheduling/engine";
import { localToInstant, wallClock } from "../src/scheduling/time";

const POLICY = { slot_step_min: 30, min_notice_hours: 0, booking_window_days: 60, cancel_min_hours: 24 };
const iso = (s: string) => new Date(s);
/** Hora local "HH:MM" de cada horario en la zona indicada. */
const hours = (slots: { startsAt: Date }[], tz: string) =>
  slots.map((s) => {
    const w = wallClock(tz, s.startsAt);
    return `${String(w.hour).padStart(2, "0")}:${String(w.minute).padStart(2, "0")}`;
  });

function input(overrides: Partial<EngineInput>): EngineInput {
  return {
    timezone: "America/Lima",
    policy: POLICY,
    now: iso("2026-03-01T00:00:00Z"),
    from: iso("2026-03-02T00:00:00-05:00"), // lunes 2 de marzo, Lima
    to: iso("2026-03-03T00:00:00-05:00"),
    service: { id: "svc", durationMin: 30, bufferMin: 0 },
    resources: [{ id: "r1", rules: [{ weekday: 1, startTime: "09:00", endTime: "12:00" }] }],
    appointments: [],
    timeOff: [],
    ...overrides,
  };
}

describe("motor de horarios", () => {
  it("genera horarios cada `slot_step_min` donde cabe el servicio", () => {
    const slots = computeSlots(input({}));
    expect(hours(slots, "America/Lima")).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"]);
    expect(slots[0].startsAt.toISOString()).toBe("2026-03-02T14:00:00.000Z");
    expect(slots[0].endsAt.toISOString()).toBe("2026-03-02T14:30:00.000Z");
  });

  it("el día 0 es domingo: una regla de domingo no aparece un lunes", () => {
    const slots = computeSlots(
      input({ resources: [{ id: "r1", rules: [{ weekday: 0, startTime: "09:00", endTime: "12:00" }] }] }),
    );
    expect(slots).toEqual([]);
  });

  it("una cita que termina justo cuando empieza otra no choca", () => {
    const slots = computeSlots(
      input({
        appointments: [
          { resourceId: "r1", startsAt: iso("2026-03-02T10:00:00-05:00"), endsAt: iso("2026-03-02T10:30:00-05:00"), bufferMin: 0 },
        ],
      }),
    );
    expect(hours(slots, "America/Lima")).toEqual(["09:00", "09:30", "10:30", "11:00", "11:30"]);
  });

  it("respeta el buffer de la cita existente y el del servicio nuevo", () => {
    const existing = [
      { resourceId: "r1", startsAt: iso("2026-03-02T10:00:00-05:00"), endsAt: iso("2026-03-02T10:30:00-05:00"), bufferMin: 15 },
    ];
    const policy = { ...POLICY, slot_step_min: 15 };
    // Buffer de la cita existente: 10:30 queda ocupado hasta 10:45.
    const a = computeSlots(input({ policy, appointments: existing }));
    expect(hours(a, "America/Lima")).not.toContain("10:30");
    expect(hours(a, "America/Lima")).toContain("10:45");
    // Buffer del servicio nuevo (15): 09:30 terminaría 10:00 + 15 de limpieza → choca.
    const b = computeSlots(
      input({ policy, appointments: existing.map((e) => ({ ...e, bufferMin: 0 })), service: { id: "svc", durationMin: 30, bufferMin: 15 } }),
    );
    expect(hours(b, "America/Lima")).not.toContain("09:30");
    expect(hours(b, "America/Lima")).toContain("09:15");
  });

  it("un bloqueo parcial quita solo los horarios que se cruzan con él", () => {
    const policy = { ...POLICY, slot_step_min: 15 };
    const slots = computeSlots(
      input({
        policy,
        timeOff: [{ resourceId: "r1", startsAt: iso("2026-03-02T11:00:00-05:00"), endsAt: iso("2026-03-02T11:20:00-05:00") }],
      }),
    );
    const h = hours(slots, "America/Lima");
    expect(h).toContain("10:30"); // termina 11:00, justo cuando empieza el bloqueo
    expect(h).not.toContain("10:45");
    expect(h).not.toContain("11:00");
    expect(h).not.toContain("11:15");
    expect(h).toContain("11:30");
  });

  it("un bloqueo de todo el negocio (sin recurso) afecta a todos los recursos", () => {
    const rules = [{ weekday: 1, startTime: "09:00", endTime: "12:00" }];
    const slots = computeSlots(
      input({
        resources: [{ id: "r1", rules }, { id: "r2", rules }],
        timeOff: [{ resourceId: null, startsAt: iso("2026-03-02T00:00:00-05:00"), endsAt: iso("2026-03-03T00:00:00-05:00") }],
      }),
    );
    expect(slots).toEqual([]);
  });

  it("no ofrece un servicio más largo que el hueco libre", () => {
    const slots = computeSlots(
      input({
        service: { id: "svc", durationMin: 60, bufferMin: 0 },
        appointments: [
          { resourceId: "r1", startsAt: iso("2026-03-02T09:30:00-05:00"), endsAt: iso("2026-03-02T10:00:00-05:00"), bufferMin: 0 },
          { resourceId: "r1", startsAt: iso("2026-03-02T10:45:00-05:00"), endsAt: iso("2026-03-02T12:00:00-05:00"), bufferMin: 0 },
        ],
      }),
    );
    expect(slots).toEqual([]); // el hueco 10:00–10:45 dura 45 min
  });

  it("no ofrece un servicio que se sale del horario de atención", () => {
    const slots = computeSlots(input({ service: { id: "svc", durationMin: 90, bufferMin: 0 } }));
    expect(hours(slots, "America/Lima")).toEqual(["09:00", "09:30", "10:00", "10:30"]); // 10:30 + 90 = 12:00
  });

  describe("cambio de horario de verano (Nueva York)", () => {
    const tz = "America/New_York";

    it("el domingo del salto (2:00 → 3:00) no ofrece horas inexistentes", () => {
      const slots = computeSlots(
        input({
          timezone: tz,
          from: iso("2026-03-08T00:00:00-05:00"),
          to: iso("2026-03-09T00:00:00-04:00"),
          resources: [{ id: "r1", rules: [{ weekday: 0, startTime: "01:00", endTime: "04:00" }] }],
        }),
      );
      // 02:00 y 02:30 no existen ese día. 01:30 sí: dura 30 min reales y termina a las 03:00.
      expect(hours(slots, tz)).toEqual(["01:00", "01:30", "03:00", "03:30"]);
      for (const s of slots) expect(s.endsAt.getTime() - s.startsAt.getTime()).toBe(30 * 60_000);
    });

    it("las 9:00 locales son 14:00 UTC antes del cambio y 13:00 UTC después", () => {
      const rules = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "09:00", endTime: "09:30" }));
      const slots = computeSlots(
        input({
          timezone: tz,
          from: iso("2026-03-07T00:00:00-05:00"),
          to: iso("2026-03-10T00:00:00-04:00"),
          resources: [{ id: "r1", rules }],
        }),
      );
      expect(slots.map((s) => s.startsAt.toISOString())).toEqual([
        "2026-03-07T14:00:00.000Z",
        "2026-03-08T13:00:00.000Z",
        "2026-03-09T13:00:00.000Z",
      ]);
    });

    it("el día del cambio a horario de invierno, ningún horario dura de más", () => {
      const slots = computeSlots(
        input({
          timezone: tz,
          now: iso("2026-10-25T00:00:00Z"),
          from: iso("2026-11-01T00:00:00-04:00"),
          to: iso("2026-11-02T00:00:00-05:00"),
          service: { id: "svc", durationMin: 60, bufferMin: 0 },
          policy: { ...POLICY, slot_step_min: 60 },
          resources: [{ id: "r1", rules: [{ weekday: 0, startTime: "00:00", endTime: "04:00" }] }],
        }),
      );
      expect(slots.length).toBeGreaterThan(0);
      for (const s of slots) expect(s.endsAt.getTime() - s.startsAt.getTime()).toBe(60 * 60_000);
    });
  });

  it("el resultado no depende de la zona horaria del servidor", () => {
    const tokyo = input({
      timezone: "Asia/Tokyo",
      from: iso("2026-03-02T00:00:00+09:00"),
      to: iso("2026-03-03T00:00:00+09:00"),
      resources: [{ id: "r1", rules: [{ weekday: 1, startTime: "09:00", endTime: "10:00" }] }],
    });
    const original = process.env.TZ;
    try {
      process.env.TZ = "America/Los_Angeles";
      const a = computeSlots(tokyo).map((s) => s.startsAt.toISOString());
      process.env.TZ = "Pacific/Kiritimati";
      const b = computeSlots(tokyo).map((s) => s.startsAt.toISOString());
      expect(a).toEqual(["2026-03-02T00:00:00.000Z", "2026-03-02T00:30:00.000Z"]);
      expect(b).toEqual(a);
    } finally {
      process.env.TZ = original;
    }
  });

  it("respeta el aviso mínimo y la ventana de reserva", () => {
    const base = input({
      now: iso("2026-03-02T09:10:00-05:00"),
      policy: { ...POLICY, min_notice_hours: 1 },
    });
    expect(hours(computeSlots(base), "America/Lima")[0]).toBe("10:30"); // 09:10 + 1 h → desde 10:10
    // El personal puede saltarse el aviso mínimo, pero no el pasado.
    expect(hours(computeSlots({ ...base, ignoreNotice: true }), "America/Lima")[0]).toBe("09:30");

    const farAway = input({ policy: { ...POLICY, booking_window_days: 1 } }); // now = 1 de marzo
    expect(computeSlots(farAway)).toEqual([]);
  });

  it("con varios recursos devuelve ambos, y `uniqueStarts` se queda con el preferido", () => {
    const rules = [{ weekday: 1, startTime: "09:00", endTime: "10:00" }];
    const slots = computeSlots(input({ resources: [{ id: "r1", rules }, { id: "r2", rules }] }));
    expect(slots).toHaveLength(4);
    const unique = uniqueStarts(slots);
    expect(unique.map((s) => s.resourceId)).toEqual(["r1", "r1"]);
  });

  it("pickVaried reparte entre días y mañana/tarde, en orden cronológico", () => {
    const rules = [1, 2, 3].map((weekday) => ({ weekday, startTime: "09:00", endTime: "18:00" }));
    const slots = computeSlots(
      input({ to: iso("2026-03-05T00:00:00-05:00"), resources: [{ id: "r1", rules }] }),
    );
    const picked = pickVaried(slots, "America/Lima", 6);
    expect(picked).toHaveLength(6);
    const keys = picked.map((s) => {
      const w = wallClock("America/Lima", s.startsAt);
      return `${w.day}-${w.hour < 13 ? "am" : "pm"}`;
    });
    expect(new Set(keys).size).toBe(6); // 3 días × mañana/tarde
    const times = picked.map((s) => s.startsAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("localToInstant devuelve null para una hora que no existe", () => {
    expect(localToInstant("America/New_York", { year: 2026, month: 3, day: 8 }, 2 * 60 + 30)).toBeNull();
    expect(localToInstant("America/New_York", { year: 2026, month: 3, day: 8 }, 3 * 60)?.toISOString()).toBe(
      "2026-03-08T07:00:00.000Z",
    );
  });
});
