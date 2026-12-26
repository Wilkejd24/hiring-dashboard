/** A count with its word, for the import steps: "1 row", "2 rows". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
