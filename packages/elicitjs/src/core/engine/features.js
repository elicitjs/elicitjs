// @ts-check
import { autoAxes } from '../axes.js';
import { legendsFromChannels } from '../legends.js';
import { portFeature } from '../../plot/port.js';
import { foldButton } from '../../plot/foldButton.js';
import { tip as tipGuide } from '../../guides/tip.js';
import { warn, joinPath } from '../dev.js';
import { markLabel } from '../guards.js';
import { soleLinks, linksProblem } from '../schema.js';
import { checkPadding } from '../fit.js';

/**
 * Flattens the spec's marks, elements and implicit layers into one ordered
 * feature list, and desugars `ports`, `fold`, `mark.contains` and `tip`.
 * Runs once at Elicit() time; reads no chart state.
 */

/**
 * The flattened feature list: auto axes, the author's elements and marks, then
 * the implicit legends. Stamps an id on every feature that has none.
 *
 * @param {import('../../types').ChartSpec} spec
 * @param {any} theme the resolved theme
 * @returns {any[]}
 */
export function assembleFeatures(spec, theme) {
    const { marks: userMarks = [], elements: userElements = [], axes, legends } = spec;
    // The engine stamps ids and tables on a feature and desugars its channels, so
    // it works on copies: the author's marks stay as written, and one spec (or one
    // mark) can build several charts. `channels` is copied too; a mark's `build`
    // keeps reading the map it was made with. Flattened because a composite is an array.
    // `specPath` is where the mark sits in the spec, for a warning's path. A
    // composite's parts share their entry's path.
    /** @param {any} list @param {string} key */
    const stamped = (list, key) => (Array.isArray(list) ? list : [])
        .flatMap((entry, i) => [entry].flat(Infinity).map((f) => (
            f && typeof f === 'object'
                ? { ...f, ...(f.channels && typeof f.channels === 'object' ? { channels: { ...f.channels } } : {}), specPath: `${key}[${i}]` }
                : f
        )));
    const userFeatures = [...stamped(userElements, 'elements'), ...stamped(userMarks, 'marks')];
    // Auto axes go first (behind the marks); a projection chart gets none unless
    // `axes` is set. Legends go last.
    const axesOpt = spec.projection != null && axes === undefined ? false : axes;
    const features = [
        ...autoAxes(userFeatures, axesOpt, theme),
        ...userFeatures,
        ...legendsFromChannels(userFeatures, legends),
        ...viewFeature(spec.view),
    ].flat(Infinity);

    // Unnamed glyphs of one kind share a default name. The second one in a chart
    // becomes `sticker#2`, so the engine can tell their parts apart by id.
    /** @type {Map<string, Map<string, number>>} */
    const glyphsByName = new Map();
    for (const feature of features) {
        const name = feature.defaultName;
        if (!name || !feature.glyph || typeof feature.id !== 'string') continue;
        if (!glyphsByName.has(name)) glyphsByName.set(name, new Map());
        const glyphs = /** @type {Map<string, number>} */ (glyphsByName.get(name));
        if (!glyphs.has(feature.glyph)) glyphs.set(feature.glyph, glyphs.size + 1);
        const n = /** @type {number} */ (glyphs.get(feature.glyph));
        if (n > 1 && (feature.id === name || feature.id.startsWith(`${name}/`))) {
            feature.id = `${name}#${n}${feature.id.slice(name.length)}`;
        }
    }

    features.forEach((feature, index) => {
        // `autoId` lets diagnostics tell an engine id from one the author chose.
        if (!feature.id) { feature.id = `feature-${index}`; feature.autoId = true; }
    });
    return features;
}

/**
 * `spec.view` as a feature: it draws nothing and carries the view's edits. It
 * views the x and y scales, so its edits resolve their fields from them.
 * @param {any} view
 * @returns {any[]}
 */
function viewFeature(view) {
    if (view == null) return [];
    if (typeof view !== 'object' || Array.isArray(view)) {
        warn('invalid-value', 'spec:view', 'view is an object: view: { edits: [edit.view.zoom(), edit.view.pan()] }. It is ignored.', { path: 'view' });
        return [];
    }
    const extra = Object.keys(view).filter((k) => k !== 'edits');
    if (extra.length) {
        warn('unknown-option', `spec:view:${extra.join(',')}`, `view has no option ${extra.map((k) => `"${k}"`).join(', ')}; it takes { edits }.`, { path: `view.${extra[0]}` });
    }
    const edits = [view.edits].flat(Infinity).filter((e) => e && typeof e.apply === 'function');
    if (!edits.length) return [];
    return [{
        id: 'view', type: 'view', views: 'scale', isView: true, specPath: 'view',
        edits, build: () => [],
    }];
}

/**
 * Resolve the table each feature draws: its `table` name, else the only links
 * table for a mark that draws links (`tableRole`), else the primary. A links
 * mark with several tables to choose from draws none, and says so.
 *
 * @param {any[]} features
 * @param {import('../../types').SchemaSpec} schemaSpec
 */
export function bindFeatureTables(features, schemaSpec) {
    features.forEach((feature) => {
        const named = feature.table;
        if (named != null && !schemaSpec.tables[named]) {
            warn(
                'unknown-table', `${markLabel(feature)}:table:${named}`,
                `mark ${markLabel(feature)} draws table "${named}", which the schema does not ` +
                `declare. Declared tables: ${Object.keys(schemaSpec.tables).map((n) => `"${n}"`).join(', ')}. ` +
                `Falling back to "${schemaSpec.primary}".`, { path: joinPath(feature.specPath, 'table') }
            );
        }
        if (named != null && schemaSpec.tables[named]) return;
        if (feature.tableRole !== 'links') {
            feature.table = schemaSpec.byRole[feature.tableRole] || schemaSpec.primary;
            return;
        }
        const found = soleLinks(schemaSpec);
        if (!found.table && found.candidates.length) {
            warn(
                'unknown-table', `${markLabel(feature)}:table:links`,
                `mark ${markLabel(feature)} names no table, and ${linksProblem('links', found.candidates)} ` +
                'It draws nothing until then.', { path: joinPath(feature.specPath, 'table') }
            );
        }
        // With no links table at all, the mark's own build says what it needs.
        feature.table = found.table || (found.candidates.length ? null : schemaSpec.primary);
    });
}

/**
 * A mark's `where`: the rows it draws. Its build keeps only the nodes of those
 * rows (as a fold hides rows) and its `nodeBox` is null for the others, so the
 * box rule falls through to the next mark over the table. Everything else reads
 * those two (picking, ghosts, effects, ports, layouts, `chart.scene`). A series
 * mark joins its rows into one path, so `where` there warns and is ignored.
 * Runs before `ports` and `contains` are desugared, which read the box.
 *
 * @param {any[]} features
 */
export function applyWhere(features) {
    for (const f of features) {
        if (!f || f.where == null || f.views === 'scale') continue;
        const where = f.where;
        const at = joinPath(f.specPath, 'where');
        if (typeof where !== 'function') {
            warn('invalid-value', `${markLabel(f)}:where`, `mark ${markLabel(f)}: \`where\` takes a function (d, i, rows) => boolean. It draws every row.`, { path: at });
            delete f.where;
            continue;
        }
        if (f.supportsSeries) {
            warn(
                'ignored-option', `${markLabel(f)}:where:series`,
                `mark ${markLabel(f)} joins its rows into one path, so \`where\` cannot leave a row out of it. ` +
                'It draws every row. Draw the other rows with a mark of their own, or give them a `series` of their own.', { path: at }
            );
            delete f.where;
            continue;
        }
        /** @type {(row: any, i: number, rows: any[]) => boolean} */
        const takes = (row, i, rows) => {
            if (!row) return false;
            try {
                return !!where(row, i, rows);
            } catch (err) {
                warn('function-threw', `${markLabel(f)}:where:throw`, `mark ${markLabel(f)}: \`where\` threw (${err instanceof Error ? err.message : String(err)}), so the row is drawn.`, { path: at });
                return true;
            }
        };
        f.takesRow = takes;
        const build = f.build;
        if (typeof build === 'function') {
            /** @this {any} @param {any[]} rows @param {...any} rest */
            f.build = function (rows, ...rest) {
                const nodes = build.call(this, rows, ...rest) || [];
                /** @type {Map<number, boolean>} */
                const memo = new Map();
                return nodes.filter((/** @type {any} */ n) => {
                    if (!n || typeof n.index !== 'number') return true;
                    let ok = memo.get(n.index);
                    if (ok === undefined) { ok = takes(rows[n.index], n.index, rows); memo.set(n.index, ok); }
                    return ok;
                });
            };
        }
        const box = f.nodeBox;
        if (typeof box === 'function') {
            /** @param {any} row @param {number} i @param {any[]} rows @param {...any} rest */
            f.nodeBox = (row, i, rows, ...rest) => (takes(row, i, rows) ? box(row, i, rows, ...rest) : null);
        }
    }
}

/**
 * Desugar a node mark's `ports` channel into a sibling port feature
 * (plot/port.js), spliced in place after the host's glyph so it paints on top.
 * Being a separate feature keeps a port drag off the host's own edits.
 *
 * @param {any[]} features
 * @param {string | null} nodesTableName the table filling the `nodes` role
 */
export function desugarPorts(features, nodesTableName) {
    for (let i = 0; i < features.length; i++) {
        const host = features[i];
        // A port feature reads its own `ports` channel; it is not a host.
        const spec = host && !host.portHost && host.views !== 'scale' && host.channels && host.channels.ports;
        if (!spec) continue;
        delete host.channels.ports;
        if (typeof host.nodeBox !== 'function') {
            warn(
                'ignored-channel', `${markLabel(host)}:ports:box`,
                `mark ${markLabel(host)} has a \`ports\` channel, but it does not declare the box ` +
                'it draws, so there is no edge to put a port on. Put `ports` on a mark that draws ' +
                'a node shape: point, rect, ellipse, text, sticker, node, face, or a composite.', { path: joinPath(host.specPath, 'channels.ports') }
            );
            continue;
        }
        if (!nodesTableName || host.table !== nodesTableName) {
            warn(
                'structure-mismatch', `${markLabel(host)}:ports:table`,
                `mark ${markLabel(host)} has a \`ports\` channel, but it draws table ` +
                `"${host.table}", which is not a network's nodes table. Ports are where links ` +
                'meet NODES: declare schema: { structure: "network", … } and put `ports` on the ' +
                'mark drawing the nodes.', { path: joinPath(host.specPath, 'channels.ports') }
            );
            continue;
        }
        let at = i + 1;
        while (host.glyph && at < features.length && features[at] && features[at].glyph === host.glyph) at++;
        features.splice(at, 0, portFeature(host, spec));
    }
}

const FOLD_KEYS = ['field', 'value', 'fn', 'expr', 'edit', 'room', 'drop'];
const FOLD_ROOM = ['push', 'overlap'];
const FOLD_DROP = ['open', 'stay'];

/**
 * Desugar a hierarchy node mark's `fold` channel. The channel stays on the mark,
 * read raw and without its edit; with an edit it also gets a sibling button
 * feature (plot/foldButton.js), spliced in after the host's glyph. Returns the
 * fold rule the engine reads (engine/fold.js), or null.
 *
 * @param {any[]} features
 * @param {string | null} hierarchyNodes the nodes table, when the structure is a hierarchy
 * @returns {import('./fold.js').FoldRule | null}
 */
export function desugarFold(features, hierarchyNodes) {
    /** @type {import('./fold.js').FoldRule | null} */
    let rule = null;
    for (let i = 0; i < features.length; i++) {
        const host = features[i];
        const spec = host && !host.portHost && !host.foldHost && host.views !== 'scale' && host.channels && host.channels.fold;
        if (!spec) continue;
        const at = joinPath(host.specPath, 'channels.fold');
        delete host.channels.fold;
        if (typeof spec !== 'object') {
            warn('invalid-value', `${markLabel(host)}:fold:type`, `mark ${markLabel(host)}: \`fold\` is a channel, { field, edit?, room?, drop? }. It is ignored.`, { path: at });
            continue;
        }
        if (!hierarchyNodes || host.table !== hierarchyNodes) {
            warn(
                'structure-mismatch', `${markLabel(host)}:fold:table`,
                `mark ${markLabel(host)} has a \`fold\` channel, but it does not draw the nodes of a tree, ` +
                'so there is nothing below its rows to fold away. Declare a links table as a tree ' +
                '(`nesting: true` or `tree: true`) and put `fold` on the mark drawing its nodes.', { path: at }
            );
            continue;
        }
        if (typeof host.nodeBox !== 'function') {
            warn(
                'ignored-channel', `${markLabel(host)}:fold:box`,
                `mark ${markLabel(host)} has a \`fold\` channel, but it does not declare the box it draws, ` +
                'so a folded node has no size to take. Put `fold` on a mark that draws a node shape: point, rect, ellipse, shape, or a composite.', { path: at }
            );
            continue;
        }
        if (rule) {
            warn(
                'edit-conflict', `${markLabel(host)}:fold:second`,
                `mark ${markLabel(host)} has a \`fold\` channel, but ${markLabel(rule.host)} already folds this hierarchy. ` +
                'Only the first is used: put `fold` on one mark.', { path: at }
            );
            continue;
        }
        for (const key of Object.keys(spec)) {
            if (FOLD_KEYS.includes(key)) continue;
            warn('unknown-option', `${markLabel(host)}:fold:opt:${key}`, `mark ${markLabel(host)}: the \`fold\` channel has no option "${key}". It takes ${FOLD_KEYS.join(', ')}.`, { path: joinPath(at, key) });
        }
        const { edit, room = 'push', drop = 'open', ...value } = spec;
        /** @param {string} name @param {any} v @param {string[]} allowed @param {string} fallback */
        const pick = (name, v, allowed, fallback) => {
            if (allowed.includes(v)) return v;
            warn('invalid-value', `${markLabel(host)}:fold:${name}`, `mark ${markLabel(host)}: \`fold: { ${name}: ${JSON.stringify(v)} }\` is not one of ${allowed.map((a) => `"${a}"`).join(', ')}. Using "${fallback}".`, { path: joinPath(at, name) });
            return fallback;
        };
        rule = {
            host,
            channels: { fold: value },
            room: /** @type {'push' | 'overlap'} */ (pick('room', room, FOLD_ROOM, 'push')),
            drop: /** @type {'stay' | 'open'} */ (pick('drop', drop, FOLD_DROP, 'open')),
        };
        // The mark keeps the channel, read raw, so an edit of its own can name it.
        host.channels.fold = value;
        host.rawChannels = [...(host.rawChannels || []), 'fold'];
        if (!edit) continue;
        if (value.field == null) {
            warn(
                'edit-never-fires', `${markLabel(host)}:fold:field`,
                `mark ${markLabel(host)}: the \`fold\` channel carries an edit but names no field, so a click has no column to write. ` +
                'Name one: fold: { field: "folded", edit: edit.hierarchy.fold() }.', { path: at }
            );
            continue;
        }
        let after = i + 1;
        while (host.glyph && after < features.length && features[after] && features[after].glyph === host.glyph) after++;
        features.splice(after, 0, foldButton(host, value, edit));
    }
    return rule;
}

const MARK_CONTAINS_KEYS = ['where', 'padding', 'fit'];
const VALID_FIT = [true, false, 'x', 'y'];

/**
 * Warn on removed channel-level layout keys (`channels.contains`, `channels.dodge`,
 * boolean `fit: true` on non-image channels) and desugar the universal mark option
 * `contains` (`true | fn | { where?, padding?, fit? }`) into chart-side container
 * rules. Never mutates a shared dataset. `features` are the engine's copies
 * (`assembleFeatures`), so the deletes here leave the author's marks alone.
 *
 * @param {any[]} features
 * @param {string | null} hierarchyNodes the nodes table, when the structure is a hierarchy
 * @returns {{ feature: any, where: ((row: any, i: number, rows: any[]) => boolean) | null, padding: any, fit: boolean | 'x' | 'y' }[]}
 */
export function desugarContains(features, hierarchyNodes) {
    /** @type {{ feature: any, where: ((row: any, i: number, rows: any[]) => boolean) | null, padding: any, fit: boolean | 'x' | 'y' }[]} */
    const out = [];
    for (const f of features) {
        if (!f || f.views === 'scale' || f.portHost || f.foldHost) continue;
        // Guard removed channel-level syntax so scales aren't polluted and authors
        // get a direct pointer to the new API.
        if (f.channels) {
            if ('contains' in f.channels) {
                warn(
                    'ignored-channel', `${markLabel(f)}:channel:contains`,
                    `mark ${markLabel(f)} puts \`contains\` inside \`channels\`, which is no longer a channel. ` +
                    'Use `constraints.contain(...)` on the dataset, `layout.contain(...)` in `spec.layout`, ' +
                    'or the top-level mark option `contains` (e.g. `plot.rect({ contains: ... })`).', { path: joinPath(f.specPath, 'channels.contains'), hint: 'Use `layout.hierarchy.contain()` or the mark option `contains`.' }
                );
                delete f.channels.contains;
            }
            if ('dodge' in f.channels) {
                warn(
                    'ignored-channel', `${markLabel(f)}:channel:dodge`,
                    `mark ${markLabel(f)} puts \`dodge\` inside \`channels\`, which is no longer a channel. ` +
                    'Add `layout.dodge()` to `spec.layout`: `layout: [layout.dodge({ gap: 8 })]`.', { path: joinPath(f.specPath, 'channels.dodge'), hint: 'Add `layout.dodge()` to `spec.layout`.' }
                );
                delete f.channels.dodge;
            }
            for (const [ch, spec] of Object.entries(f.channels)) {
                if (ch === 'image' || ch === 'src' || !spec || typeof spec.fit !== 'boolean') continue;
                warn(
                    'unknown-option', `${markLabel(f)}:channel:fit:${ch}`,
                    `mark ${markLabel(f)} puts \`fit: ${spec.fit}\` on channel "${ch}", which is no longer a channel option. ` +
                    'Pass `fit: true` (or "x" / "y") to `layout.contain({ fit: true })` or the mark option `contains: { fit: true }`.', { path: joinPath(f.specPath, `channels.${ch}.fit`) }
                );
                // On the engine's copy of the map; the author's channel is not touched.
                const { fit: _fit, ...rest } = spec;
                f.channels[ch] = rest;
            }
        }

        const raw = f.contains;
        if (raw == null || raw === false) continue;
        delete f.contains;

        if (!hierarchyNodes || f.table !== hierarchyNodes) {
            warn(
                'structure-mismatch', `${markLabel(f)}:contains:table`,
                `mark ${markLabel(f)} states \`contains\`, but it does not draw the nodes of a tree, ` +
                'so nothing can be nested in its rows. Declare a links table as a tree ' +
                '(`nesting: true` or `tree: true`) and put `contains` on the mark drawing its nodes.', { path: joinPath(f.specPath, 'contains') }
            );
            continue;
        }
        if (typeof f.nodeBox !== 'function') {
            warn(
                'ignored-option', `${markLabel(f)}:contains:box`,
                `mark ${markLabel(f)} states \`contains\`, but it does not declare the box it draws, ` +
                'so it has no inside. Use a mark that draws a node shape: point, rect, ellipse, shape, or a composite.', { path: joinPath(f.specPath, 'contains') }
            );
            continue;
        }

        /** @type {((row: any, i: number, rows: any[]) => boolean) | null} */
        let where = null;
        let padding;
        /** @type {boolean | 'x' | 'y'} */
        let fit = false;

        if (typeof raw === 'function') {
            where = raw;
        } else if (raw && typeof raw === 'object') {
            for (const key of Object.keys(raw)) {
                if (MARK_CONTAINS_KEYS.includes(key)) continue;
                const hint = ['arrange', 'gap', 'columns', 'keep'].includes(key)
                    ? 'arrangements moved to `spec.layout`: use layout.row(), layout.column(), layout.grid(), layout.pack() or layout.dodge().'
                    : key === 'fn'
                        ? 'the container predicate is `where`: contains: { where: d => … } (or pass the function directly).'
                        : `options are: ${MARK_CONTAINS_KEYS.join(', ')}.`;
                warn('unknown-option', `${markLabel(f)}:contains:opt:${key}`, `mark ${markLabel(f)} \`contains: { ${key}: … }\`: ${hint}`, { path: joinPath(f.specPath, `contains.${key}`) });
            }
            if (typeof raw.where === 'function') where = raw.where;
            padding = raw.padding;
            checkPadding(padding, {
                key: `${markLabel(f)}:contains`, said: (p) => `mark ${markLabel(f)} \`contains: { ${p} }\``,
                path: joinPath(f.specPath, 'contains.padding'),
            });
            if (raw.fit !== undefined) {
                if (VALID_FIT.includes(raw.fit)) fit = raw.fit;
                else warn('invalid-value', `${markLabel(f)}:contains:fit`, `mark ${markLabel(f)} \`contains: { fit: ${JSON.stringify(raw.fit)} }\`: use true, false, "x" or "y".`, { path: joinPath(f.specPath, 'contains.fit') });
            }
        } else if (raw !== true) {
            warn('invalid-value', `${markLabel(f)}:contains:type`, `mark ${markLabel(f)} \`contains\` must be true, a predicate function, or { where?, padding?, fit? }.`, { path: joinPath(f.specPath, 'contains') });
            continue;
        }

        out.push({ feature: f, where, padding, fit });
    }
    return out;
}

/**
 * Desugar each mark's `tip` shorthand into a tip guide bound to that mark.
 *
 * @param {any[]} features
 * @returns {any[]}
 */
export function tipGuidesOf(features) {
    return features
        .filter((f) => f && f.views !== 'scale' && f.tip != null && f.tip !== false)
        .map((f) => tipGuide({
            mark: f.id,
            // `true` shows every column; a list or function says what; an object
            // is the guide's own options (text, format, anchor, …).
            ...(f.tip === true ? {}
                : (Array.isArray(f.tip) || typeof f.tip === 'function') ? { text: f.tip }
                    : f.tip),
        }));
}

/**
 * The channel map of the mark that draws a table, for an edit writing a table
 * its own mark doesn't draw (connect writes a link row). Memoized per table.
 *
 * @param {any[]} features
 * @returns {(name: string) => Record<string, any> | null}
 */
export function viewerChannelsOf(features) {
    /** @type {Record<string, Record<string, any> | null>} */
    const viewerChannels = {};
    /** @param {string} name @returns {Record<string, any> | null} */
    return (name) => {
        if (name in viewerChannels) return viewerChannels[name];
        const viewers = features.filter((f) => f && f.views !== 'scale' && !f.portHost && !f.foldHost
            && f.table === name && f.channels);
        const fieldOf = (/** @type {any} */ f, /** @type {string} */ ch) =>
            (f.channels[ch] && f.channels[ch].field) || null;
        for (const ch of ['source', 'target', 'sourceSide', 'targetSide']) {
            const named = new Set(viewers.map((f) => fieldOf(f, ch)).filter(Boolean));
            if (named.size > 1) {
                warn(
                    'edit-conflict', `viewers:${name}:${ch}`,
                    `marks drawing table "${name}" name different columns for \`${ch}\` ` +
                    `(${[...named].map((n) => `"${n}"`).join(', ')}). An edit writing that table ` +
                    'uses the first. Name the column on one mark, or the same column on each.'
                );
            }
        }
        viewerChannels[name] = viewers.length ? viewers[0].channels : null;
        return viewerChannels[name];
    };
}
