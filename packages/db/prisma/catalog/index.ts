/* R9-MANAGED: the one list of catalog algorithms. Order here is the library order (sortOrder = position). */
import type { CatalogEntry } from "./types";
import bubbleSort from "./bubble-sort";
import mergeSort from "./merge-sort";
import linearSearch from "./linear-search";
import binarySearch from "./binary-search";
import breadthFirstSearch from "./breadth-first-search";
import depthFirstSearch from "./depth-first-search";

export const CATALOG: readonly CatalogEntry[] = [
  bubbleSort,
  mergeSort,
  linearSearch,
  binarySearch,
  breadthFirstSearch,
  depthFirstSearch,
];

export { CATEGORIES } from "./categories";
export type { CatalogCategory } from "./categories";
export type { CatalogEntry } from "./types";
