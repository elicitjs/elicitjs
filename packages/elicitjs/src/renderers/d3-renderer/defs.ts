// What the SVG renderer keeps in <defs>: gradients, picture fills and the clip.
import * as d3 from "d3";
import { fillBox, imageLayout } from "../shared.ts";
import { warn } from "../../core/dev.ts";
import { putAttr } from "./dom.ts";
import type { Drawn } from "./dom.ts";
import type { FeatureNode } from '../../types.ts';

export class SvgDefs {
    declare _svgOf: () => Drawn | null;
    declare imageFills: any[];
    declare _gradients: Map<string, string> | null;
    declare _gradPrefix: string;
    declare _imagePrefix: string;
    declare _imageSizes: Map<string, { w: number, h: number } | null> | null;
    declare _clipId: string;

  /** @param svgOf the root svg as a d3 selection, or null before the first frame */
  constructor(svgOf: () => Drawn | null) {
    this._svgOf = svgOf;
    // This frame's picture fills, claimed as nodes are styled (imageFill) and
    // written after the draw (writeImageFills). The renderer empties it each frame.
    this.imageFills = [];
    this._gradients = null;
    this._gradPrefix = "";
    this._imagePrefix = "";
    this._imageSizes = null;
    this._clipId = "";
  }

  /** The url() of the <clipPath> for `clip`, written into <defs>; null for no clip. */
  clipUrl(svg: Drawn, clip: { x: number, y: number, width: number, height: number } | null): string | null {
    if (!clip) return null;
    let defs: Drawn = svg.select("defs");
    if (defs.empty()) defs = svg.insert("defs", ":first-child");
    if (!this._clipId) this._clipId = `ec${Math.random().toString(36).slice(2, 8)}`;
    let cp: Drawn = defs.select(`#${this._clipId}`);
    if (cp.empty()) cp = defs.append("clipPath").call(putAttr, "id", this._clipId);
    let r: Drawn = cp.select("rect");
    if (r.empty()) r = cp.append("rect");
    r.call(putAttr, "x", clip.x).call(putAttr, "y", clip.y).call(putAttr, "width", clip.width).call(putAttr, "height", clip.height);
    return `url(#${this._clipId})`;
  }

  /**
   * The id of the <linearGradient> for a gradient spec, created in <defs> on
   * first use. Keyed by the spec's JSON; prefixed per renderer instance.
   */
  gradientId(spec: { stops: [number, string][], direction?: 'vertical' | 'horizontal' }): string {
    if (!this._gradients) {
      this._gradients = new Map();
      this._gradPrefix = `eg${Math.random().toString(36).slice(2, 8)}`;
    }
    const key = JSON.stringify(spec);
    const hit = this._gradients.get(key);
    if (hit) return hit;
    const id = `${this._gradPrefix}-${this._gradients.size}`;
    this._gradients.set(key, id);
    const svg = this._svgOf();
    if (svg) {
      let defs: Drawn = svg.select("defs");
      if (defs.empty()) defs = svg.insert("defs", ":first-child");
      const horizontal = spec.direction === "horizontal";
      const g = defs.append("linearGradient")
        .attr("id", id)
        .attr("gradientUnits", "objectBoundingBox")
        .attr("x1", 0).attr("y1", horizontal ? 0 : 1)
        .attr("x2", horizontal ? 1 : 0).attr("y2", 0);
      for (const [offset, color] of spec.stops || []) {
        g.append("stop").attr("offset", `${Math.round(offset * 100)}%`).attr("stop-color", color);
      }
    }
    return id;
  }

  /**
   * The fill for a node's `fillImage`: `url(#…)` of the pattern slot it claims
   * this frame, or "none" when it has no box. Slots are claimed in draw order,
   * so a node keeps its slot (and its loaded <image>) from frame to frame.
   */
  imageFill(d: FeatureNode): string {
    const box = fillBox(d);
    if (!box || !(box.width > 0 && box.height > 0)) return "none";
    if (!this._imagePrefix) this._imagePrefix = `ei${Math.random().toString(36).slice(2, 8)}`;
    const fills = this.imageFills;
    const id = `${this._imagePrefix}-${fills.length}`;
    fills.push({ id, box, image: d.fillImage });
    return `url(#${id})`;
  }

  /**
   * A picture's own size in px, or null until it loads. A miss starts the load
   * and writes the patterns again when it arrives; a failed load warns once.
   */
  _imageSize(href: string): { w: number, h: number } | null {
    if (!this._imageSizes) this._imageSizes = new Map();
    const known = this._imageSizes.get(href);
    if (known !== undefined) return known;
    this._imageSizes.set(href, null);
    if (typeof Image === "undefined") return null;
    const img = new Image();
    img.onload = () => {
      (this._imageSizes as Map<string, any>).set(href, { w: img.naturalWidth, h: img.naturalHeight });
      this.writeImageFills();
    };
    img.onerror = () => warn('load-failed', "image:load", `could not load the image "${href}" (later failures are not reported).`);
    img.src = href;
    return null;
  }

  /**
   * Write this frame's picture fills as <pattern>s in <defs>. A pattern tile is
   * one picture (repeating) or the picture plus the box (not), so only the
   * tiles CSS would draw show.
   */
  writeImageFills() {
    const fills = this.imageFills;
    const svg = this._svgOf();
    if (!svg) return;
    let defs: Drawn = svg.select("defs");
    if (defs.empty()) {
      if (!fills.length) return;
      defs = svg.insert("defs", ":first-child");
    }
    const self = this;
    defs.selectAll("pattern.image-fill")
      .data(fills, (f: any) => f.id)
      .join((enter: any) => {
        const p = enter.append("pattern").attr("class", "image-fill").attr("patternUnits", "userSpaceOnUse");
        p.append("image").attr("preserveAspectRatio", "none");
        return p;
      })
      .attr("id", (f: any) => f.id)
      .each(function (this: any, f: any) {
        const { box, image } = f;
        const size = image.fit === "fill" ? { w: 0, h: 0 } : self._imageSize(image.href);
        const pattern = d3.select(this);
        pattern.select("image").attr("href", image.href);
        // Not loaded yet: a zero-size pattern paints nothing.
        if (!size) {
          pattern.attr("width", 0).attr("height", 0);
          return;
        }
        const at = imageLayout(image, box, size.w, size.h);
        pattern
          .attr("x", at.x)
          .attr("y", at.y)
          .attr("width", at.repeatX ? at.width : box.width + at.width)
          .attr("height", at.repeatY ? at.height : box.height + at.height)
          .select("image")
          .attr("x", 0)
          .attr("y", 0)
          .attr("width", at.width)
          .attr("height", at.height);
      });
  }
}
