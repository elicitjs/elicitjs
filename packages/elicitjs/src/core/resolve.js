// @ts-check
// resolve.js — one global scale per channel, shared by every mark. The engine
// unions each channel's fields across marks, asks the schema what they are, and
// builds one scale; edits invert through the same objects.
//
//   measure (data type):  channel `type` > schema `type` > inference from values
//   scale (how to draw):  spec.scales[ch] > channel `scale` > scaleTypeFor(...)
//   domain:               the union of the schema domains of every field on the
//                         axis (an error bar's mean/lo/hi), else inferred from values;
//                         an open discrete domain adds the values its rows hold

import { createScale, createPairedScale, adoptScale, holdDomain, scaleKey, bandwidthOf, slotWidthOf, nestOffsetScale, offsetScaleOf, SCALE_TYPES } from "./scales.js";
import {
  inferMeasureType,
  inferDomainFromValues,
  unionDomains,
  domainDirection,
  scaleTypeFor,
  channelRange,
  schemeRange,
  axisOf,
  pairOf,
  offsetParentOf,
  frameSpecOf,
  isDiscreteMeasure,
  outsideDomainOutput,
  PIXEL_SIZE_CHANNELS,
} from "./encoding.js";
import { createViewProjection } from "./projection.js";

// Scales re-resolve every render; `warn` dedups once per key.
import { warn as warnOnce, joinPath } from "./dev.js";
import { refDomain, fieldsOf, isRefType, valueDomain, hullOf } from "./schema.js";
import { markLabel } from "./guards.js";

/**
 * An open discrete domain is a starting set: the declared list, then every other
 * value the field's table holds, in order of first appearance. Read off the rows at
 * each resolve, so every write path and every chart on the dataset agree, and a
 * value leaves the domain with its last row. Any other field comes back as is.
 * @param {import('../types').FieldSchema} declared
 * @param {string} field
 * @param {any[]} rows the field's whole table
 * @returns {import('../types').FieldSchema}
 */
function withRowValues(declared, field, rows) {
  if (!declared.open || !Array.isArray(declared.domain) || !isDiscreteMeasure(declared.type)) return declared;
  const domain = [...declared.domain];
  const seen = new Set(domain);
  for (const row of rows) {
    const v = row ? row[field] : undefined;
    if (v == null || seen.has(v)) continue;
    seen.add(v);
    domain.push(v);
  }
  return domain.length === declared.domain.length ? declared : { ...declared, domain };
}

/**
 * A continuous domain with an open end (`null` in the schema, stored as an
 * infinity) has no pixel for that end, so the scale spans the rows on that side,
 * as a field with no domain does. With no row beyond the closed end it spans one
 * unit (a day on a time scale). A closed domain comes back as is.
 * @param {any[]} domain
 * @param {import('../types').ScaleType} type
 * @param {boolean} temporal the field holds dates
 * @param {any[]} values the values on the axis
 * @returns {any[]}
 */
function closeOpenEnds(domain, type, temporal, values) {
  if (domain.length !== 2) return domain;
  const [a, b] = domain.map((d) => (d instanceof Date ? d.getTime() : Number(d)));
  if (Number.isNaN(a) || Number.isNaN(b) || (Number.isFinite(a) && Number.isFinite(b))) return domain;
  const [vlo, vhi] = inferDomainFromValues(type, values).map(Number);
  let lo = Number.isFinite(Math.min(a, b)) ? Math.min(a, b) : vlo;
  let hi = Number.isFinite(Math.max(a, b)) ? Math.max(a, b) : vhi;
  const unit = temporal ? 864e5 : 1;
  if (!(hi > lo)) {
    if (Number.isFinite(Math.min(a, b))) hi = lo + unit;
    else lo = hi - unit;
  }
  const out = a <= b ? [lo, hi] : [hi, lo];
  return temporal ? out.map((n) => new Date(n)) : out;
}

/**
 * Bring the three forms a `scale` option can take to one shape.
 *   'log'                          -> { type: 'log' }
 *   { type: 'sqrt', range: [...] } -> itself
 *   d3.scaleBand().padding(0.3)    -> { instance }
 * @param {any} opt
 * @returns {{ type?: import('../types').ScaleType, range?: any[], instance?: any, [k: string]: any }}
 */
function normalizeScaleOption(opt) {
  if (opt == null) return {};
  if (typeof opt === "function") return { instance: opt };
  if (typeof opt === "string")
    return { type: /** @type {import('../types').ScaleType} */ (opt) };
  return opt;
}

/**
 * Two option values that say the same: equal, or arrays / plain objects of equal values.
 * @param {any} a @param {any} b
 * @returns {boolean}
 */
function sameOption(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => sameOption(a[k], b[k]));
}

/**
 * When a second mark states a scale on a bucket the first already set, does any
 * of it go unused? The first is used, with `spec.scales` over it; a key the
 * second states that neither says the same of is lost.
 * @param {any} first @param {any} second @param {any} chart the `spec.scales` entry
 * @returns {boolean}
 */
function losesScale(first, second, chart) {
  const f = normalizeScaleOption(first);
  const s = normalizeScaleOption(second);
  const c = normalizeScaleOption(chart);
  // A d3 scale is used whole: two are the same only by identity.
  if (f.instance || s.instance) return !c.instance && f.instance !== s.instance;
  return Object.keys(s).some((k) => k !== "domain" && !(k in c) && !sameOption(f[k], s[k]));
}

/**
 * Where a mark's channel option sits in the spec, for a warning's path.
 * @param {any} feature @param {string} ch @param {string} key
 * @returns {string | undefined}
 */
function channelPath(feature, ch, key) {
  return feature.specPath ? joinPath(feature.specPath, 'channels', ch, key) : undefined;
}

/** A `scale` option as a dev message shows it. @param {any} opt @returns {string} */
function showScale(opt) {
  if (typeof opt === "function") return "a d3 scale";
  return JSON.stringify(opt);
}

/**
 * Does a `scale` option (a ScaleSpec, not a d3 scale) carry a `domain`? It is
 * ignored there: the schema owns the domain.
 * @param {any} opt
 * @returns {boolean}
 */
function strayDomain(opt) {
  return !!opt && typeof opt === "object" && opt.domain !== undefined && typeof opt.domain !== "function";
}

/**
 * A map's window: the lon and lat domains, once a zoom, a pan or `setDomain` has
 * written one. Null while both are as declared, when the projection draws as the
 * spec fitted it and a declared domain only limits a write.
 * @param {Record<string, { fieldRefs: { table: string, field: string }[], schemas: any[] }>} acc
 * @param {Record<string, string>} bucketChannel
 * @param {import('../types').SchemaSpec | null | undefined} seed the schema as declared
 * @returns {import('./projection.js').MapWindow | null}
 */
function mapWindowOf(acc, bucketChannel, seed) {
  if (!seed) return null;
  /** @type {(number[] | null)[]} */
  const now = [null, null];
  let moved = false;
  for (const [bucket, a] of Object.entries(acc)) {
    const pair = pairOf(bucketChannel[bucket] || bucket);
    if (!pair) continue;
    const domain = unionDomains("quantitative", a.schemas.map((e) => e.domain).filter(Boolean));
    if (!domain || domain.length < 2) continue;
    const was = unionDomains("quantitative", a.fieldRefs
      .map((r) => /** @type {any[]} */ (seed.tables[r.table] && seed.tables[r.table].fields[r.field] && seed.tables[r.table].fields[r.field].domain))
      .filter(Boolean));
    const lo = Math.min(...domain.map(Number));
    const hi = Math.max(...domain.map(Number));
    if (!(hi > lo)) continue;
    if (!was || Math.min(...was.map(Number)) !== lo || Math.max(...was.map(Number)) !== hi) moved = true;
    now[pair.component] = [lo, hi];
  }
  if (!moved || !now[0] || !now[1]) return null;
  return { lon: /** @type {[number, number]} */ (now[0]), lat: /** @type {[number, number]} */ (now[1]) };
}

/**
 * The limit on the values of an axis's fields, once a domain edit has moved one of
 * them off its declared domain: the hull of each field's declared and current
 * domain (`valueDomain`), with no limit for a field declared without one. Null
 * while every field is as declared, so the drawn domain bounds a value as before.
 * A zoom narrows the drawn domain; this keeps a value free to leave the window.
 * @param {{ fieldRefs: { table: string, field: string }[] }} a the bucket
 * @param {import('../types').SchemaSpec | null} schemaSpec
 * @param {import('../types').SchemaSpec | null | undefined} seed the schema as declared
 * @param {boolean} temporal
 * @param {any[]} like the drawn domain, for the direction
 * @returns {any[] | null}
 */
function limitOf(a, schemaSpec, seed, temporal, like) {
  if (!schemaSpec || !seed || !Array.isArray(like) || like.length < 2) return null;
  const ends = (/** @type {any} */ d) => (Array.isArray(d) ? d.map((v) => +v).join(",") : "");
  let moved = false;
  /** @type {any[][]} */
  const limits = [];
  for (const r of a.fieldRefs) {
    const now = schemaSpec.tables[r.table] && schemaSpec.tables[r.table].fields[r.field];
    const was = seed.tables[r.table] && seed.tables[r.table].fields[r.field];
    if (!now || !was || (now.type !== "quantitative" && now.type !== "temporal")) continue;
    if (ends(now.domain) !== ends(was.domain)) moved = true;
    limits.push(valueDomain(now, was) || [-Infinity, Infinity]);
  }
  return moved && limits.length ? hullOf(limits, temporal, like) : null;
}

/**
 * Resolves global scales across features.
 * @param {any[]} features
 * @param {Record<string, any[]>} tables the chart's dataset, one rows array per table name
 * @param {import('../types').ChartSpec & { schema: import('../types').Schema, schemaSpec: import('../types').SchemaSpec }} spec
 *   the engine's live spec view: `schema` is the primary table's field map,
 *   `schemaSpec` the canonical schema.
 * @param {{ width: number, height: number }} dims
 * @returns {import('../types').ScaleMap}
 */
export function resolveScales(features, tables, spec, dims) {
  /** @type {Record<string, import('../types').FieldSchema>} */
  const schema = spec.schema || {};
  /** @type {import('../types').SchemaSpec | null} */
  const schemaSpec = spec.schemaSpec || null;
  /** @type {Record<string, import('../types').ScaleSpec>} */
  const chartScales = spec.scales || {};
  /** @type {import('../types').SchemaSpec | null | undefined} */
  const seedSpec = /** @type {any} */ (spec).seedSchemaSpec;

  // A feature's rows and its own table's field map: each field is looked up in the
  // table it came from.
  /** @param {any} feature @returns {any[]} */
  const rowsOf = (feature) =>
    (tables && (tables[feature.table] || tables[spec.schemaSpec ? spec.schemaSpec.primary : ''])) || [];
  /** @param {any} feature @returns {Record<string, import('../types').FieldSchema>} */
  const fieldsFor = (feature) => (schemaSpec ? fieldsOf(schemaSpec, feature.table) : schema);

  // Per bucket: fields (first-seen order), their FieldSchemas (same order), any
  // explicit type or scale option, the marks' hints, and all values (for inference).
  /** @type {Record<string, { fields: string[], fieldRefs: { table: string, field: string }[], schemas: any[], undeclared: string[], measure?: any, measureFrom?: any, scaleOpt?: any, scaleFrom?: any, discretePref?: any, countAxis?: any, radiusRange?: any, values: any[] }>} */
  const acc = {};

  /** @param {string} ch */
  const ensure = (ch) => acc[ch] || (acc[ch] = { fields: [], fieldRefs: [], schemas: [], undeclared: [], values: [] });

  // Which scale a channel feeds. Positional channels bucket by axis (x1/x2 into x),
  // so span endpoints share one scale. Non-positional channels bucket by
  // (channel, field): one scale per encoding, shared by marks stating the same
  // encoding. A non-positional channel with no field keeps the bare channel name.
  // `bucketMembers` records the channel names that fed each bucket (for aliasing);
  // `bucketChannel` the channel a bucket belongs to.
  /** @type {Record<string, Set<string>>} */
  const bucketMembers = {};
  /** @type {Record<string, string>} */
  const bucketChannel = {};
  /** @param {string} ch @param {any} chSpec @returns {string} */
  const bucketOf = (ch, chSpec) => {
    const axis = axisOf(ch);
    const bucket = axis || scaleKey(ch, chSpec && chSpec.field != null ? chSpec.field : undefined);
    (bucketMembers[bucket] || (bucketMembers[bucket] = new Set())).add(ch);
    bucketChannel[bucket] = axis || ch;
    return bucket;
  };

  // Several marks may push one field's values more than once; inference dedupes.
  for (const feature of features) {
    const channels = feature.channels || {};
    // When marks disagree on a shared axis, 'band' wins: a dot renders fine on a band.
    const pref = feature.discreteScale || "band";
    const rawChannels = new Set(feature.rawChannels || []);
    for (const [ch, chSpec] of Object.entries(channels)) {
      if (!chSpec) continue;
      // `scale: null` reads the field raw: no scale, no schema entry needed.
      if (chSpec.scale === null) continue;

      // `scale: 'frame'` is a composite's local box, built per datum. Skipped before
      // bucketOf so glyph geometry never widens the chart's axes.
      if (frameSpecOf(chSpec)) continue;

      // A raw channel (`Mark.rawChannels`) resolves no scale. It may name another
      // table's column, which this pass cannot see.
      if (rawChannels.has(ch)) continue;

      // A derived channel (`{ fn }`) is visual space, so it feeds no scale. Skipped
      // explicitly so a stray `scale`/`type` can't contaminate a shared bucket.
      if (typeof chSpec.fn === "function" && chSpec.field == null) {
        if (chSpec.scale !== undefined || chSpec.type !== undefined) {
          // Key is `fnopt:`; plot/mark.js owns `fn:<channel>`.
          warnOnce(
            'ignored-option', `fnopt:${ch}`,
            `channel "${ch}" is derived ({ fn }) — its result is used ` +
              `as-is in visual space, so its "${chSpec.scale !== undefined ? "scale" : "type"}" ` +
              `is ignored. Drop it, or use a field channel if you want a scale.`,
          );
        }
        continue;
      }

      // `domain` and `range` are not channel options (the schema owns the domain,
      // the scale the range). A leftover silently takes the default range, so warn.
      for (const [key, where] of [
        ["domain", "the spec's schema"],
        ["range", "this channel's `scale`"],
      ]) {
        if (chSpec[key] === undefined) continue;
        warnOnce(
          'ignored-option', `stray:${key}:${ch}`,
          `channel "${ch}" declares "${key}", which is ignored. Move it to ` +
            `${where}: ${key === "range" ? `scale: { range: [...] }` : `schema: { <field>: { domain: [...] } }`}.`,
        );
      }

      if (strayDomain(chSpec.scale)) {
        warnOnce(
          'ignored-option', `stray:domain:scale:${ch}`,
          `channel "${ch}" declares "domain" inside its \`scale\`, which is ignored. A domain ` +
            `describes the data, so it lives on the spec's schema: schema: { <field>: { domain: [...] } }.`,
        );
      }

      const bucket = bucketOf(ch, chSpec);
      const a = ensure(bucket);
      if (chSpec.type != null) {
        if (a.measure == null) { a.measure = chSpec.type; a.measureFrom = feature; }
        else if (a.measure !== chSpec.type) {
          const channel = bucketChannel[bucket];
          warnOnce(
            'scale-mismatch', `measure:channel:${channel}:${a.measure}:${chSpec.type}`,
            `marks ${markLabel(a.measureFrom)} and ${markLabel(feature)} share channel "${channel}" but state ` +
              `different types (${a.measure}, ${chSpec.type}). Using the first: ${a.measure}.`,
            { hint: `State the type on one mark, or the same on both; or declare it once in the schema.`, path: channelPath(feature, ch, 'type') },
          );
        }
      }
      if (chSpec.scale != null) {
        if (a.scaleOpt == null) { a.scaleOpt = chSpec.scale; a.scaleFrom = feature; }
        // Only a second, different scale costs more than one comparison.
        else if (a.scaleOpt !== chSpec.scale) {
          const channel = bucketChannel[bucket];
          const lost = losesScale(a.scaleOpt, chSpec.scale, chartScales[channel]);
          if (lost) {
            warnOnce(
              'scale-mismatch', `scale:conflict:${channel}:${showScale(a.scaleOpt)}:${showScale(chSpec.scale)}`,
              `marks ${markLabel(a.scaleFrom)} and ${markLabel(feature)} share channel "${channel}" but state ` +
                `different scales (${showScale(a.scaleOpt)}, ${showScale(chSpec.scale)}). ` +
                `Using the first: ${showScale(a.scaleOpt)}.`,
              { hint: `State the scale on one mark, or the same on both; or set it once in spec.scales.${channel}.`, path: channelPath(feature, ch, 'scale') },
            );
          }
        }
      }
      if (a.discretePref !== "band") a.discretePref = pref;
      // Which way a count axis runs: a per-mark hint, accumulated like `discretePref`.
      if (a.countAxis == null && feature.countAxis) a.countAxis = feature.countAxis;
      // The px extent of a radius axis, declared by the polar mark.
      if (a.radiusRange == null && feature.radiusRange) a.radiusRange = feature.radiusRange;

      if (chSpec.field != null) {
        if (!a.fields.includes(chSpec.field)) a.fields.push(chSpec.field);
        // Field names are not unique across tables; `fieldRefs` qualifies each by
        // its table so a domain edit writes the right schema.
        const owner = feature.table;
        if (owner != null && !a.fieldRefs.some((r) => r.table === owner && r.field === chSpec.field)) {
          a.fieldRefs.push({ table: owner, field: chSpec.field });
        }
        // The declaration comes from the field's own table, known only here.
        const declared = fieldsFor(feature)[chSpec.field];
        // A `ref` is a category whose domain is derived from the column it points
        // at. Substituted here so the rest of resolution never sees refs.
        if (declared && isRefType(declared.type) && schemaSpec) {
          a.schemas.push({
            type: 'categorical',
            domain: refDomain(schemaSpec, declared, tables),
            open: true,
          });
        } else if (declared) a.schemas.push(withRowValues(declared, chSpec.field, rowsOf(feature)));
        else if (!a.undeclared.includes(chSpec.field)) a.undeclared.push(chSpec.field);
        for (const d of rowsOf(feature)) a.values.push(d[chSpec.field]);
      } else if (chSpec.datum !== undefined) {
        // A data-space constant still needs the axis to exist and to span it.
        a.values.push(chSpec.datum);
      }
    }
  }

  // Build one scale per bucket that is actually used, then alias it onto every
  // raw channel name that fed the bucket (so scales.x1 === scales.x2 === scales.x).
  /** @type {import('../types').ScaleMap} */
  const scales = {};

  // The chart's projection. It rides on the scale map (a reserved key), and the
  // paired lon/lat scales below go through it.
  const projection = createViewProjection(spec.projection, dims, spec.projection != null ? mapWindowOf(acc, bucketChannel, /** @type {any} */ (spec).seedSchemaSpec) : null);
  if (projection) /** @type {any} */ (scales).projection = projection;

  // Which encoding this is among those sharing a channel (first-seen order). The
  // automatic colour path rotates scheme families by it; index 0 defers to the theme.
  /** @type {Record<string, number>} */
  const bucketIndex = {};
  /** @type {Record<string, number>} */
  const seenPerChannel = {};
  // Offset buckets, fitted to their parent's slot once every scale exists (below).
  /** @type {{ bucket: string, channel: string, parent: 'x' | 'y', opt: any }[]} */
  const offsets = [];
  // The channels whose `spec.scales` entry was read, to report the keys that were not.
  /** @type {Set<string>} */
  const readScales = new Set();
  for (const [bucket, a] of Object.entries(acc)) {
    // The channel this bucket belongs to. A non-positional key is `channel\0field`,
    // so anything that wants a channel name reads this, not the key.
    const channel = bucketChannel[bucket] || bucket;
    const hasData = a.values.some((v) => v != null);
    // A constant-only channel has nothing to scale; leave it unresolved.
    if (!a.fields.length && !hasData) continue;
    // Counted after the skip, so a constant-only channel takes no palette slot.
    bucketIndex[bucket] = seenPerChannel[channel] || 0;
    seenPerChannel[channel] = bucketIndex[bucket] + 1;

    const entries = a.schemas;
    for (const f of a.undeclared) {
      warnOnce(
        'unknown-column', `schema:${f}:${channel}`,
        `field "${f}" is encoded on channel "${channel}" but not declared in ` +
          `schema; inferring its type and domain from data. Declare it in the Elicit ` +
          `spec's schema — the schema is the contract of the elicited dataset.`,
      );
    }
    // A paired axis (lon, lat) places through the projection, so it needs no
    // range and infers no domain: only a declared domain limits it.
    const pair = pairOf(channel);
    if (pair) {
      if (!projection) continue; // the geo marks report a missing projection
      const declared = [];
      for (const e of entries) if (e.domain) declared.push(e.domain);
      const current = unionDomains("quantitative", declared) || null;
      const paired = createPairedScale(projection, pair, current, dims,
        limitOf(a, schemaSpec, seedSpec, false, current || [-Infinity, Infinity]));
      paired.fields = a.fields;
      paired.fieldRefs = a.fieldRefs;
      scales[bucket] = paired;
      for (const name of bucketMembers[bucket] || []) {
        if (scales[name] === undefined) scales[name] = paired;
      }
      continue;
    }
    // No schema entry and no rows (the last one was deleted): the unknown-column
    // warning above stands, and the scale is built empty, as it is with rows.

    const opt = {
      ...normalizeScaleOption(a.scaleOpt),
      ...normalizeScaleOption(chartScales[channel]),
    };
    readScales.add(channel);

    // 1. What the data IS. An explicit channel type overrides the schema, which
    //    overrides inference. Fields sharing an axis must agree.
    const declared = entries.map((e) => e.type).filter(Boolean);
    if (new Set(declared).size > 1) {
      warnOnce(
        'scale-mismatch', `measure:${channel}`,
        `fields ${a.fields.map((f) => `"${f}"`).join(", ")} share channel "${channel}" ` +
          `but declare different schema types (${[...new Set(declared)].join(", ")}). ` +
          `Using "${declared[0]}".`,
      );
    }
    /** @type {import('../types').MeasureType} */
    const measure = a.measure || declared[0] || inferMeasureType(a.values);

    // 2. How this channel draws it.
    /** @type {import('../types').ScaleType} */
    let type =
      opt.type || scaleTypeFor(channel, measure, a.discretePref || "band");
    // An unknown name builds a linear scale; say so rather than draw it quietly.
    if (!opt.instance && !SCALE_TYPES.includes(type)) {
      warnOnce(
        'invalid-value', `scale:type:${channel}:${type}`,
        `channel "${channel}" names scale type "${type}", which is not one this library ` +
          `builds, so it gets a linear scale. Scale types are: ${SCALE_TYPES.join(", ")}.`,
      );
      type = "linear";
    }

    // 3. The domain, unioned across every field on the axis (the schema owns it).
    /** @type {any[][]} */
    const declaredDomains = [];
    for (const e of entries) if (e.domain) declaredDomains.push(e.domain);
    // Fields sharing an axis that declare it in opposite directions: the first wins.
    if (!isDiscreteMeasure(measure)) {
      const dirs = declaredDomains.map(domainDirection).filter((d) => d !== 0);
      if (new Set(dirs).size > 1) {
        warnOnce(
          'invalid-value', `domain:direction:${channel}`,
          `fields ${a.fields.map((f) => `"${f}"`).join(", ")} share channel "${channel}" but ` +
            `declare their domains in opposite directions, one reversed (high to low) and one not. ` +
            `Using the first: ${dirs[0] === -1 ? "reversed" : "low to high"}.`,
          { hint: `Write every domain on the axis the same way round.` },
        );
      }
    }
    const unioned = unionDomains(measure, declaredDomains);
    const domain = unioned && !isDiscreteMeasure(measure)
      ? closeOpenEnds(unioned, type, measure === "temporal", a.values)
      : unioned || inferDomainFromValues(type, a.values);

    // A log scale has no place for zero, and none for a domain that crosses it.
    if (type === "log" && !opt.instance) {
      const nums = domain.map(Number).filter(Number.isFinite);
      const [lo, hi] = [Math.min(...nums), Math.max(...nums)];
      if (nums.length && lo <= 0 && hi >= 0) {
        warnOnce(
          'scale-mismatch', `scale:log:${channel}`,
          `channel "${channel}" has a log scale over the domain [${lo}, ${hi}], which includes ` +
            `zero. log is undefined at zero, so nothing can be placed and no gesture inverts. ` +
            `Use scale: "symlog", or declare a domain that starts above zero.`,
        );
      }
    }

    const positional = !!axisOf(channel);
    // Range precedence: an explicit `range` array wins; then a named `scheme`
    // (colour channels only — resolves to a palette / sampled ramp); then the
    // channel's built-in default. `reverse` flips whichever of those landed.
    const fromScheme = schemeRange(opt.scheme, type, domain.length);
    if (opt.scheme && !fromScheme) {
      warnOnce(
        'unknown-name', `scheme:${opt.scheme}`,
        `channel "${channel}" names colour scheme "${opt.scheme}", which is not one this ` +
          `library knows, so the channel's default range is used instead. Scheme names ` +
          `are d3's, lower-case: blues, viridis, turbo, rdbu, tableau10, …`,
      );
    }
    // An author's scale keeps its own range off the x and y axes, so no default
    // is worked out for it (working one out for width or height warns).
    let range =
      opt.range ||
      fromScheme ||
      (opt.instance && !positional ? undefined : channelRange(channel, type, dims, spec.theme, {
        // Colour reads the measure, the encoding index and the category count.
        measure,
        index: bucketIndex[bucket] || 0,
        count: domain.length,
        // Which way a count axis runs — declared by the mark, accumulated above.
        countAxis: a.countAxis,
        radiusRange: a.radiusRange,
      }));
    if (opt.reverse && Array.isArray(range)) range = [...range].reverse();

    // An author's scale is adopted as a copy, so their instance is never mutated.
    const scale = opt.instance
      ? adoptScale(typeof opt.instance.copy === "function" ? opt.instance.copy() : opt.instance, {
          range: opt.range ? undefined : range,
          positional,
          domain,
          declared: declaredDomains.length > 0,
        })
      : createScale({
          ...opt,
          type,
          domain,
          // The theme's band spacing, when the channel names no padding.
          bandPadding: spec.theme && /** @type {any} */ (spec.theme).bandPadding,
          // Nested sub-bands abut by default; the gap between groups is the parent's padding.
          ...(offsetParentOf(channel) && opt.padding == null ? { padding: 0 } : {}),
        }, /** @type {any[]} */ (range));

    if (scale) {
      // Encoding must not change the domain (a legend reads it after the marks).
      holdDomain(scale, outsideDomainOutput(channel, spec.theme));
      // The schema fields that fed this scale, first-seen; an editable axis writes
      // a domain edit back to them. `fieldRefs` is the same list qualified by table.
      scale.fields = a.fields;
      scale.fieldRefs = a.fieldRefs;
      // What bounds a value when the drawn domain does not: the declared domain
      // under a zoom, or an open end, which the drawn domain closes at the rows.
      const limit = isDiscreteMeasure(measure) ? null
        : limitOf(a, schemaSpec, seedSpec, measure === "temporal", domain)
          || (unioned && domain !== unioned ? unioned : null);
      if (limit) scale.limit = limit;
      // Always publish under the bucket key ('x', or 'fill\0group'): axis-keyed
      // lookups expect scales.x whenever any x-axis channel is in play.
      scales[bucket] = scale;
      // Alias onto every channel name that fed the bucket (scales.x1 === scales.x).
      // First wins, deliberately: with two encodings on one channel the bare name
      // points at the first. Readers that know their field use the composite key.
      // Never make it last-wins.
      for (const name of bucketMembers[bucket] || []) {
        if (scales[name] === undefined) scales[name] = scale;
      }
      const parent = offsetParentOf(channel);
      if (parent) offsets.push({ bucket, channel, parent, opt });
    }
  }

  // `spec.scales` is keyed by channel. An entry no scale read is ignored, and so
  // is a `domain` in one: the schema owns the domain.
  for (const [key, entry] of Object.entries(chartScales)) {
    if (entry == null) continue;
    if (strayDomain(entry)) {
      warnOnce(
        'ignored-option', `stray:domain:scales:${key}`,
        `spec.scales.${key} declares "domain", which is ignored. A domain describes the ` +
          `data, so it lives on the spec's schema: schema: { <field>: { domain: [...] } }.`,
        { path: `scales.${key}.domain` },
      );
    }
    if (readScales.has(key)) continue;
    const axis = axisOf(key);
    // A size field with no scale on its channel is pixels, so a chart-level scale
    // for it is never read: say where the scale goes instead.
    if (PIXEL_SIZE_CHANNELS.includes(key) && features.some((f) => {
      const c = f.channels && f.channels[key];
      return c && c.field != null && c.scale === null;
    })) {
      warnOnce(
        'unknown-option', `scales:key:${key}`,
        `spec.scales.${key} is not read, so it is ignored: a "${key}" field with no scale on ` +
          `its channel is read as pixels.`,
        { path: `scales.${key}`, hint: `State the scale on the channel: ${key}: { field, scale: { range: [...] } }.` },
      );
      continue;
    }
    warnOnce(
      'unknown-option', `scales:key:${key}`,
      `spec.scales.${key} is not read, so it is ignored: no mark encodes a field through a ` +
        `"${key}" scale. Its keys are channel names (x, y, fill, size, …)` +
        (axis && axis !== key ? `; "${key}" shares the "${axis}" scale, so write scales: { ${axis}: … }.` : "."),
      { path: `scales.${key}` },
    );
  }

  // ── Offset scales: a category nested inside x or y ─────────────────────────
  // Fitted once the parent exists: the range is one parent slot in px. `yOffset`
  // runs [width, 0] so domain[0] sits at the bottom, like a band y axis. An
  // author's `range` is slot-local px, kept as given.
  for (const { bucket, channel, parent, opt } of offsets) {
    const scale = /** @type {any} */ (scales)[bucket];
    const parentScale = /** @type {any} */ (scales)[parent];
    const width = slotWidthOf(parentScale);
    if (width === undefined) {
      warnOnce(
        'scale-mismatch', `offset:${channel}:parent`,
        parentScale
          ? `channel "${channel}" nests a second category inside each "${parent}" category, ` +
            `but "${parent}" is continuous here, so there is no slot to divide and the offset ` +
            `is ignored. Declare the "${parent}" field categorical or ordinal.`
          : `channel "${channel}" nests a second category inside each "${parent}" category, ` +
            `but no mark encodes "${parent}", so the offset is ignored. Bind "${parent}" to a ` +
            `categorical field.`,
      );
      continue;
    }
    let range = opt.range || (channel === "yOffset" ? [width, 0] : [0, width]);
    if (opt.reverse && !opt.range) range = [...range].reverse();
    nestOffsetScale(scale, parentScale, range);
  }

  // ── A derived count scale ──────────────────────────────────────────────────
  // A `waffle` encodes a count column (built above). A `dotStack` derives it: one
  // row is one token, so the scale comes from the mark's pitch (`2r + gap`), with
  // a domain of however many whole tokens fit the plot.
  if (scales.count === undefined) {
    const counter = features.find(
      (f) => f && f.countAxis && f.countPitch > 0,
    );
    if (counter) {
      const along = counter.countAxis === "x" ? dims.width : dims.height;
      const capacity = Math.max(1, Math.floor(along / counter.countPitch));
      const span = capacity * counter.countPitch;
      const derived = createScale(
        { type: "linear", domain: [0, capacity] },
        counter.countAxis === "x" ? [0, span] : [dims.height, dims.height - span],
      );
      if (derived) scales.count = derived;
    }
  }

  // A width-limited counting mark (square cells fitting its band) draws a block
  // shorter than the count range. It declares `countLayout`, and the count range
  // is fitted to it once the band scale is known.
  const laid = features.find((f) => f && f.countAxis && typeof f.countLayout === "function");
  const count = /** @type {any} */ (scales).count;
  if (laid && count && typeof count.range === "function") {
    const bandAxis = laid.countAxis === "x" ? "y" : "x";
    // The block's thickness is its slot: the sub-band when the mark nests an
    // offset in its category, else the category's band.
    const nested = offsetScaleOf(scales, laid.channels, bandAxis);
    const thickness = bandwidthOf(nested || scales[bandAxis], 20);
    const r = count.range();
    const blockLen = Math.abs(r[1] - r[0]);
    const dom = count.domain();
    const domainSpan = Math.abs(Number(dom[dom.length - 1]) - Number(dom[0])) || 1;
    const span = laid.countLayout({ thickness, blockLen, domainSpan });
    if (Number.isFinite(span) && span > 0 && Math.abs(span - blockLen) > 0.5) {
      count.range(laid.countAxis === "x" ? [0, span] : [dims.height, dims.height - span]);
    }
  }

  // ── Unscaled positions ─────────────────────────────────────────────────────
  // An x or y channel with `scale: null` holds pixels, so its inverse is the
  // identity: an edit reads it back through a scale over the plot, kept under the
  // channel's own key, so it feeds no axis.
  for (const feature of features) {
    for (const [ch, chSpec] of Object.entries((feature && feature.channels) || {})) {
      const axis = axisOf(ch);
      if (!chSpec || chSpec.scale !== null || chSpec.field == null || (axis !== "x" && axis !== "y")) continue;
      const key = scaleKey(ch, chSpec.field);
      if (/** @type {any} */ (scales)[key]) continue;
      const extent = axis === "x" ? dims.width : dims.height;
      /** @type {any} */ (scales)[key] = createScale({ type: "linear", domain: [0, extent] }, [0, extent]);
    }
  }

  return scales;
}
