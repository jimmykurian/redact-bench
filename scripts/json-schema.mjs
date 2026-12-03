// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A validator for the part of JSON Schema 2020-12 that the files in schemas/ use. A
// keyword it does not know is an error, so a schema cannot ask for a check that never
// runs. See docs/architecture/decisions/0006.

const ANNOTATIONS = new Set(["$schema", "$id", "$defs", "title", "description"]);

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (Number.isInteger(value)) return "integer";
  return typeof value;
}

function isType(value, type) {
  const actual = typeOf(value);
  return actual === type || (type === "number" && actual === "integer");
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function resolve(root, ref) {
  if (!ref.startsWith("#/")) throw new Error(`Unsupported $ref "${ref}"; use a "#/..." pointer.`);
  let node = root;
  for (const part of ref.slice(2).split("/")) {
    node = node?.[part];
    if (node === undefined) throw new Error(`The $ref "${ref}" points at nothing.`);
  }
  return node;
}

const KEYWORDS = {
  $ref: (value, ref, at, ctx) => check(value, resolve(ctx.root, ref), at, ctx),
  type: (value, type, at) => {
    const types = Array.isArray(type) ? type : [type];
    return types.some((name) => isType(value, name))
      ? []
      : [`${at} must be ${types.join(" or ")}, and is ${typeOf(value)}`];
  },
  const: (value, expected, at) =>
    same(value, expected) ? [] : [`${at} must be ${JSON.stringify(expected)}`],
  enum: (value, allowed, at) =>
    allowed.some((item) => same(value, item))
      ? []
      : [`${at} must be one of ${allowed.map((item) => JSON.stringify(item)).join(", ")}`],
  minimum: (value, min, at) =>
    typeof value === "number" && value < min ? [`${at} must be at least ${min}`] : [],
  maximum: (value, max, at) =>
    typeof value === "number" && value > max ? [`${at} must be at most ${max}`] : [],
  minLength: (value, min, at) =>
    typeof value === "string" && [...value].length < min
      ? [`${at} must have at least ${min} character(s)`]
      : [],
  pattern: (value, pattern, at) =>
    typeof value === "string" && !new RegExp(pattern, "u").test(value)
      ? [`${at} must match ${pattern}`]
      : [],
  minItems: (value, min, at) =>
    Array.isArray(value) && value.length < min ? [`${at} must have at least ${min} item(s)`] : [],
  maxItems: (value, max, at) =>
    Array.isArray(value) && value.length > max ? [`${at} must have at most ${max} item(s)`] : [],
  items: (value, schema, at, ctx) =>
    Array.isArray(value)
      ? value.flatMap((item, index) => check(item, schema, `${at}[${index}]`, ctx))
      : [],
  required: (value, names, at) =>
    typeOf(value) === "object"
      ? names.filter((name) => !(name in value)).map((name) => `${at} must have "${name}"`)
      : [],
  properties: (value, properties, at, ctx) =>
    typeOf(value) === "object"
      ? Object.entries(properties).flatMap(([name, schema]) =>
          name in value ? check(value[name], schema, `${at}.${name}`, ctx) : [],
        )
      : [],
  additionalProperties: (value, schema, at, ctx, parent) => {
    if (typeOf(value) !== "object") return [];
    const known = new Set(Object.keys(parent.properties ?? {}));
    return Object.entries(value)
      .filter(([name]) => !known.has(name))
      .flatMap(([name, item]) =>
        schema === false
          ? [`${at} must not have "${name}"`]
          : schema === true
            ? []
            : check(item, schema, `${at}.${name}`, ctx),
      );
  },
  oneOf: (value, schemas, at, ctx) => {
    const results = schemas.map((schema) => check(value, schema, at, ctx));
    const matches = results.filter((errors) => errors.length === 0).length;
    if (matches === 1) return [];
    if (matches > 1) return [`${at} matches ${matches} of the alternatives, and must match one`];
    // Show the alternative that came closest.
    const closest = results.reduce((best, errors) => (errors.length < best.length ? errors : best));
    return [`${at} matches none of the alternatives; the closest fails because ${closest[0]}`];
  },
};

function check(value, schema, at, ctx) {
  const errors = [];
  for (const [keyword, argument] of Object.entries(schema)) {
    if (ANNOTATIONS.has(keyword)) continue;
    const rule = KEYWORDS[keyword];
    if (rule === undefined) {
      throw new Error(
        `The schema uses "${keyword}", which scripts/json-schema.mjs does not check; use a supported keyword or add it there with a test.`,
      );
    }
    errors.push(...rule(value, argument, at, ctx, schema));
  }
  return errors;
}

/** Walks a schema and throws on a keyword the validator does not check or a broken $ref. */
export function checkSchema(schema, root = schema) {
  for (const [keyword, argument] of Object.entries(schema)) {
    if (keyword === "$ref") resolve(root, argument);
    if (ANNOTATIONS.has(keyword) && keyword !== "$defs") continue;
    if (keyword !== "$defs" && KEYWORDS[keyword] === undefined) check(null, schema, "$", { root });
    const children =
      keyword === "$defs" || keyword === "properties"
        ? Object.values(argument)
        : keyword === "items" || keyword === "additionalProperties"
          ? [argument]
          : keyword === "oneOf"
            ? argument
            : [];
    for (const child of children) {
      if (typeof child === "object" && child !== null) checkSchema(child, root);
    }
  }
}

/**
 * Validates a value against a schema.
 * @returns {string[]} one sentence fragment per problem, each starting with the path; empty when valid
 */
export function validate(value, schema) {
  return check(value, schema, "$", { root: schema });
}
