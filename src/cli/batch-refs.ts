/**
 * Offline check of `$N` item references in a batch.
 *
 * `$N` is the Nth item THIS batch made: create and group ops are numbered in op order from $0, and the macros that
 * make items (ring, grid, create_many, and orbit with itemType) take one slot per item. An op that names `$N`
 * before N items exist fails in the Studio at run time; this finds it without a browser, in the Studio's words.
 */

import { relationOptionItemRefs } from '../types/code-generator.js';

export interface BadItemRef {
  /** Path of the field, e.g. `operations[3].itemId`. */
  path: string;
  message: string;
}

const REF = /^\$(\d+)$/;
const SK_REF = /^\$sk(\d+)$/;

function whole(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fallback;
}

/** How many items one op makes (each takes the next $N slot). */
function slotsMade(op: Record<string, unknown>): number {
  switch (op.type) {
    case 'create':
    case 'link':
    case 'group':
    case 'import_image':
    case 'import_svg':
    case 'import_video':
      return 1;
    case 'media':
      return op.action === undefined || op.action === 'upload_video' ? 1 : 0;
    case 'ring':
      return Math.max(0, whole(op.count, 12));
    case 'grid':
      return Math.max(0, whole(op.rows, 1)) * Math.max(0, whole(op.cols, 1));
    case 'create_many':
      return Array.isArray(op.items) ? op.items.length : 0;
    case 'orbit':
      return op.itemType !== undefined ? 1 : 0;
    default:
      return 0;
  }
}

/** [path suffix, value] of every field of an op that names an item, so a `$N` in it can be checked. */
function itemRefFields(op: Record<string, unknown>): Array<[string, unknown]> {
  const out: Array<[string, unknown]> = [];
  for (const key of op.type === 'link' ? ['from', 'to'] : ['itemId', 'sourceId', 'targetId', 'targetItemId']) {
    if (op[key] !== undefined) out.push([key, op[key]]);
  }
  relationOptionItemRefs(op.relationType, op.relationOptions).forEach(([k, v]) => out.push([`relationOptions.${k}`, v]));
  if (Array.isArray(op.itemIds)) op.itemIds.forEach((v, i) => out.push([`itemIds[${i}]`, v]));
  if (op.type === 'timeline' && Array.isArray(op.tweens)) {
    op.tweens.forEach((tw, ti) => {
      const to = tw && typeof tw === 'object' ? (tw as { to?: unknown }).to : undefined;
      if (Array.isArray(to)) to.forEach((v, i) => out.push([`tweens[${ti}].to[${i}]`, v]));
      else if (to !== undefined) out.push([`tweens[${ti}].to`, to]);
    });
  }
  if (op.type === 'pattern') {
    const m = op.members;
    if (Array.isArray(m)) {
      m.forEach((v, i) => out.push([`members[${i}]`, v]));
    } else if (m && typeof m === 'object') {
      const mo = m as { ids?: unknown; refs?: unknown };
      if (Array.isArray(mo.ids)) mo.ids.forEach((v, i) => out.push([`members.ids[${i}]`, v]));
      if (Array.isArray(mo.refs)) mo.refs.forEach((v, i) => out.push([`members.refs[${i}]`, v]));
    }
    const p = op.params;
    if (p && typeof p === 'object' && (p as { target?: unknown }).target !== undefined) {
      out.push(['params.target', (p as { target?: unknown }).target]);
    }
  }
  return out;
}

export function findBadItemRefs(ops: ReadonlyArray<Record<string, unknown>>): BadItemRef[] {
  const bad: BadItemRef[] = [];
  let made = 0;
  let skeletonsMade = 0;
  ops.forEach((op, index) => {
    if (!op || typeof op !== 'object') return;
    for (const [suffix, value] of itemRefFields(op)) {
      const m = typeof value === 'string' ? REF.exec(value) : null;
      if (!m) continue;
      const n = Number(m[1]);
      if (n >= made) {
        bad.push({
          path: `operations[${index}].${suffix}`,
          message:
            `$${n} is item number ${n} THIS batch made (create and group ops are numbered, in op order, from $0), and it has made ${made} so far. `
            + 'Put the ops that make it first, or pass the item id.',
        });
      }
    }
    if (op.type === 'rigging' && typeof op.skeletonId === 'string') {
      const skm = SK_REF.exec(op.skeletonId);
      if (skm) {
        const sn = Number(skm[1]);
        if (sn >= skeletonsMade) {
          bad.push({
            path: `operations[${index}].skeletonId`,
            message:
              `$sk${sn} is skeleton number ${sn} THIS batch made (create_skeleton and apply_rig_preset ops are numbered, in op order, from $sk0), and it has made ${skeletonsMade} so far. `
              + 'Put create_skeleton or apply_rig_preset first, or pass the skeleton id.',
          });
        }
      }
    }
    made += slotsMade(op);
    if (op.type === 'rigging' && (op.action === 'create_skeleton' || op.action === 'apply_rig_preset')) {
      skeletonsMade += 1;
    }
  });
  return bad;
}
