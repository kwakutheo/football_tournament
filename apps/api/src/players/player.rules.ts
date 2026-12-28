export interface RegistrationSuburb {
  suburbName: string;
}

export function ensureSameSuburb(targetSuburb: string, registrations: RegistrationSuburb[]): void {
  const hasDifferentSuburb = registrations.some(
    (registration) => registration.suburbName.trim().toLowerCase() !== targetSuburb.trim().toLowerCase()
  );
  if (hasDifferentSuburb) {
    throw new Error('A player cannot represent two different suburbs');
  }
}

export function ensureOutsidePlayerLimit(isOutsideOtwetiri: boolean, activeOutsideCount: number): void {
  if (isOutsideOtwetiri && activeOutsideCount >= 3) {
    throw new Error('A team can register a maximum of three outside-Otwetiri players');
  }
}
