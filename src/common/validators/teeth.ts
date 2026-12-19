/** Dentição permanente, sistema FDI (R11), na ordem do odontograma do front (src/data/teeth.js). */
export const FDI_TEETH = [
  '18', '17', '16', '15', '14', '13', '12', '11',
  '21', '22', '23', '24', '25', '26', '27', '28',
  '48', '47', '46', '45', '44', '43', '42', '41',
  '31', '32', '33', '34', '35', '36', '37', '38',
] as const;

const ORDER = new Map<string, number>(FDI_TEETH.map((tooth, index) => [tooth, index]));

export function sortTeeth(teeth: Iterable<string>): string[] {
  return [...new Set(teeth)].sort((a, b) => (ORDER.get(a) ?? 99) - (ORDER.get(b) ?? 99));
}
