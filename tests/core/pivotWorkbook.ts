// The sales table the pivot tests read.

type Written = string | number | boolean;

export const SALES: Written[][] = [
  ["Region", "Month", "Product", "Salesperson", "Sales"],
  ["North", "March", "Produce", "Buchanan", 10201],
  ["North", "March", "Beverages", "Davolio", 3522],
  ["North", "April", "Produce", "Davolio", 6328],
  ["South", "March", "Meat", "Buchanan", 8414],
  ["South", "April", "Beverages", "Buchanan", 5487],
  ["North", "March", "Meat", "Davolio", 8200],
  ["South", "April", "Produce", "Davolio", 7173],
];
