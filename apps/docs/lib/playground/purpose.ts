/**
 * One line on what each common keyword is for, where its API table only has a
 * summary shared with its whole family. Shown above that summary, linked to the
 * keyword's own section.
 */
export const PURPOSE: Record<string, { line: string; route?: string }> = {
  'constraints.clamp': { line: 'Bounds a field between `min` and `max`.', route: '/constraints#clamp' },
  'constraints.maintainSum': { line: 'Holds a field’s total at `total`. Raising one row lowers the others.', route: '/constraints#sum' },
  'constraints.unique': { line: 'Allows one row per key.', route: '/constraints#unique' },
  'constraints.ordering': { line: 'Keeps the fields of a row in order, such as low ≤ best ≤ high.', route: '/constraints#ordering' },
  'constraints.follow': { line: 'Moves a range with its mean.', route: '/constraints#follow' },
  'constraints.symmetric': { line: 'Keeps a range symmetric about its mean.', route: '/constraints#follow' },
  'constraints.monotonic': { line: 'Keeps a curve from going back on itself: always rising, or always falling.', route: '/constraints#monotonic' },
  'constraints.spacing': { line: 'Keeps neighbouring rows a distance apart.', route: '/constraints#spacing' },
  'constraints.snap': { line: 'Rounds a field to steps of `step`.' },
  'constraints.count': { line: 'Caps the number of rows at `max`.' },
  'edit.move': { line: 'Drag a mark to set its position.', route: '/editing/gestures#move' },
  'edit.resize': { line: 'Drag outward to set a magnitude, such as a radius.', route: '/editing/gestures#resize' },
  'edit.slide': { line: 'Drag along one axis to set a magnitude.', route: '/editing/gestures#slide' },
  'edit.rotate': { line: 'Drag around a pivot to set an angle.', route: '/editing/gestures#rotate' },
  'edit.cycle': { line: 'Click to step a value through its domain.', route: '/editing/gestures#multi' },
  'edit.create': { line: 'Click empty space to add a row there.', route: '/editing/existence#create' },
  'edit.remove': { line: 'Remove the row under the gesture.', route: '/editing/existence#existence' },
  'edit.select': { line: 'Click to select rows. The selection is state, not data.', route: '/editing/selection' },
  'guides.rule': { line: 'A reference line at a value.', route: '/guides/rules#annotations' },
  'guides.region': { line: 'A shaded band between two values.', route: '/guides/rules#annotations' },
  'guides.remaining': { line: 'Shows how much of a total is left to place.', route: '/guides/rules#remaining' },
  'guides.tip': { line: 'A tooltip for a mark’s rows.', route: '/guides/tooltips#tips' },
  'guides.crosshair': { line: 'Lines and a readout that follow the pointer.', route: '/guides/tooltips#crosshair' },
  'guides.image': { line: 'An image behind the marks.', route: '/guides/rules#image' },
};
