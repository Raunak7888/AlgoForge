/* The one list of catalog algorithms. Order here is the library order (sortOrder = position). */
import type { CatalogEntry } from "./types";
import { SEARCHING } from "./searching";
import { SORTING } from "./sorting";
import { ARRAY_TECHNIQUES } from "./array-techniques";
import { LINKED_LIST } from "./linked-list";
import { STACK_QUEUE } from "./stack-queue";
import { TREE_BST } from "./tree-bst";
import { GRAPH } from "./graph";
import { HASH } from "./hash";
import { DYNAMIC_PROGRAMMING } from "./dynamic-programming";

export const CATALOG: readonly CatalogEntry[] = [
  ...SEARCHING,
  ...SORTING,
  ...ARRAY_TECHNIQUES,
  ...LINKED_LIST,
  ...STACK_QUEUE,
  ...TREE_BST,
  ...GRAPH,
  ...HASH,
  ...DYNAMIC_PROGRAMMING,
];

export { CATEGORIES } from "./categories";
export type { CatalogCategory } from "./categories";
export type { CatalogEntry } from "./types";
