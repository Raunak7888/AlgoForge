/**
 * Hand-written argument hints for the AI prompt (and anything else that documents the script language).
 * It is an overlay on the generated operation metadata: it is looked up, never generated or guessed.
 * argExamples.test.ts keeps it honest: every `json` argument has an example, every example is run through the
 * real compiler without a rejection, and no entry names an operation or argument that does not exist.
 */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export interface ArgHint {
    /** Values that work exactly as written. Only `json` arguments carry examples. */
    readonly examples?: readonly JsonValue[];
    /** One short rule or tip. */
    readonly note?: string;
}
/** operation name -> argument name -> hint */
export type OpHints = Readonly<Record<string, Readonly<Record<string, ArgHint>>>>;
export type DsName = "array" | "stack" | "queue" | "linkedlist" | "doublylinkedlist" | "circularlinkedlist" | "tree" | "bst" | "map" | "set" | "graph";

const LIST_VALUE: ArgHint = { note: "A list such as [1, 2, 3] runs the operation once per item." };

const ARRAY: OpHints = {
    append: { value: LIST_VALUE },
    prepend: { value: LIST_VALUE },
    moveMarkOne: { direction: { note: "Moves the mark one cell to the left or to the right." } },
};
const STACK: OpHints = { push: { value: { note: "A list such as [1, 2, 3] pushes each item in turn (the last one ends on top)." } } };
const QUEUE: OpHints = { enqueue: { value: { note: "A list such as [1, 2, 3] enqueues each item in turn (the first one is at the front)." } } };
const LINKED_LIST: OpHints = { append: { value: LIST_VALUE }, prepend: { value: LIST_VALUE } };

const TREE: OpHints = {
    initialize: {
        data: {
            note: "A list of values (a bst inserts them one by one, a binary tree fills level by level) or a nested { value, left, right } shape. Ids: a bst numbers its nodes n1, n2, ... in list order; a binary tree or a shape numbers them top-down, left subtree before right.",
            examples: [[10, 5, 15, 3, 7], { value: 10, left: { value: 5 }, right: { value: 15 } }],
        },
    },
    insert: { value: { note: "A BST holds all numbers or all strings, and a value that is already in the tree is rejected. A list such as [8, 3, 10] inserts one value per item." } },
    insertNode: { side: { note: "The side of parentId that is still empty." } },
    setType: { to: { note: "A tree can become a bst only when its values are already in BST order; otherwise the operation is rejected." } },
};

const MAP: OpHints = {
    initialize: {
        entries: {
            note: "A list of [key, value] pairs (any key type; 1 and \"1\" are different keys) or an object { key: value } (keys become text). A repeated key updates the earlier entry.",
            examples: [[["apple", 1], ["pear", 2]], { apple: 1, pear: 2 }],
        },
    },
    set: { key: { note: "Keys keep their type: 1 and \"1\" are different keys." } },
};
const SET: OpHints = {
    initialize: {
        entries: {
            note: "A list of values. A repeated value is ignored; 1 and \"1\" are different values.",
            examples: [[1, "1", 10]],
        },
    },
    add: { key: { note: "Values keep their type: 1 and \"1\" are different values." } },
};

const GRAPH: OpHints = {
    initialize: {
        data: {
            note: "vertices is a list of labels. Each edge is [fromIndex, toIndex] or { from, to }, counting positions in vertices from 0. Vertex i gets the id v(i+1): v1, v2, ... Edges carry no weight unless the graph was made weighted first (setProps { weighted: true }, then [from, to, weight]).",
            examples: [{ vertices: ["A", "B", "C", "D"], edges: [[0, 1], [0, 2], { from: 1, to: 3 }] }],
        },
    },
    setProps: {
        props: {
            note: "Booleans weighted, directed and connected; leave out the ones that stay as they are.",
            examples: [{ weighted: true }, { directed: true }],
        },
    },
    addVertex: {
        value: { note: "The label shown in the vertex. The vertex gets the lowest free id (v1, v2, ...); two vertices may share a label." },
        at: { note: "Optional position on the canvas, in pixels.", examples: [{ x: 390, y: 240 }] },
    },
};

export const ARG_EXAMPLES: Readonly<Record<DsName, OpHints>> = {
    array: ARRAY,
    stack: STACK,
    queue: QUEUE,
    linkedlist: LINKED_LIST,
    doublylinkedlist: LINKED_LIST,
    circularlinkedlist: LINKED_LIST,
    tree: TREE,
    bst: TREE,
    map: MAP,
    set: SET,
    graph: GRAPH,
};
