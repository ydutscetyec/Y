/**
 * How many colors to put across a row.
 *
 * Five, unless four divides the lineup more evenly. Fifteen colors sit in three neat
 * rows; a sixteenth would otherwise be left alone on a fourth. The shop adds colors
 * from the admin dashboard, so this has to hold for whatever number turns up.
 *
 * Plain module, not the client one it used to live in: the homepage strip is a server
 * component and cannot call into a client file.
 */
export const columnsFor = (n: number) => {
  const fullness = (c: number) => (n % c === 0 ? Infinity : n % c);
  return fullness(4) > fullness(5) ? 4 : 5;
};

export const columnStyle = (n: number) => ({ gridTemplateColumns: `repeat(${columnsFor(n)}, minmax(0, 1fr))` });
