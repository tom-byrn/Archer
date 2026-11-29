/**
 * The scale that fits a drawing into a box: never larger than it is (a small
 * diagram keeps its size), never below `min`, past which the box scrolls
 * instead, so text stays readable on a phone.
 */
export function fitScale(
  content: { w: number; h: number },
  box: { w: number; h: number },
  min = 0,
): number {
  if (content.w <= 0 || content.h <= 0 || box.w <= 0 || box.h <= 0) return 1;
  return Math.max(min, Math.min(1, box.w / content.w, box.h / content.h));
}
