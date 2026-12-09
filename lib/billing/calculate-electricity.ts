// Công thức: docs/BILLING.md §1-2. Pure functions, không side effect.
import type {
  SingleMeterInput,
  SingleMeterBreakdown,
  DualMeterInput,
  DualMeterBreakdown,
} from "./types";
import { roundVnd } from "./round";

export function calculateSingleMeterElectricity(
  input: SingleMeterInput
): SingleMeterBreakdown {
  const consumedKwh = input.newIndex - input.oldIndex;
  const electricity = roundVnd(consumedKwh * input.electricityRate);
  const tax = roundVnd(electricity * (input.electricityTaxPercent / 100));
  const totalElectric = electricity + tax;

  return {
    meterType: "single",
    oldIndex: input.oldIndex,
    newIndex: input.newIndex,
    consumedKwh,
    electricity,
    tax,
    totalElectric,
  };
}

export function calculateDualMeterElectricity(
  input: DualMeterInput
): DualMeterBreakdown {
  const consumedIndoor = input.indoor.newIndex - input.indoor.oldIndex;
  const consumedOutdoor = input.outdoor.newIndex - input.outdoor.oldIndex;
  const consumedKwh = consumedIndoor + consumedOutdoor;
  const electricity = roundVnd(consumedKwh * input.electricityRate);

  // Chỉ MỘT trong hai áp dụng — xem docs/BILLING.md §2 (invariant).
  let surcharge = 0;
  let tax = 0;
  if (input.dualMeterSurchargePercent > 0) {
    surcharge = roundVnd(electricity * (input.dualMeterSurchargePercent / 100));
  } else {
    tax = roundVnd(electricity * (input.electricityTaxPercent / 100));
  }
  const totalElectric = electricity + surcharge + tax;

  return {
    meterType: "dual",
    indoor: input.indoor,
    outdoor: input.outdoor,
    consumedIndoor,
    consumedOutdoor,
    consumedKwh,
    electricity,
    surcharge,
    tax,
    totalElectric,
  };
}
