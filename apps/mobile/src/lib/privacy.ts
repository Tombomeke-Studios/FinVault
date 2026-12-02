// Privacy mode (#129): with amounts hidden, every formatted amount keeps its
// currency sign and +/- (so you still see what kind of number it is) but its
// digits become "••••". The length is fixed, so a hidden balance does not
// give away how big it is.

const NUMBER_RUN = /\d(?:[\d.,\s  ]*\d)?/;

export function maskAmount(formatted: string): string {
  return formatted.replace(NUMBER_RUN, '••••');
}
