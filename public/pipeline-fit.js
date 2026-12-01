// How the Agents diagram fits its box (the user, 2026-11-28: "remove the scroll button on the diagram, it should be
// scalable"). pipeline-layout.js lays the boxes out for the width it is given, but a wide pipeline (five producers
// side by side) can still come out wider than the box, and the box used to scroll sideways. Now the canvas shrinks
// with a CSS transform until it fits, and is never enlarged past its natural size (text would blur and the boxes
// would no longer match the rest of the page).
//
//   PURE: PipelineFit.fit(layWidth, layHeight, boxWidth) -> { scale, left, height }
//     scale   0 < scale <= 1, applied as transform: scale(s) from the canvas top left corner
//     left    the canvas offset in px that centres it when it is narrower than the box
//     height  the box height after scaling, so nothing under the diagram overlaps it
(() => {
  function fit(layWidth, layHeight, boxWidth) {
    const w = Number(layWidth) || 0
    const h = Number(layHeight) || 0
    const box = Number(boxWidth) || 0
    if (!box || !w) return { scale: 1, left: 0, height: h }
    const scale = Math.min(1, box / w)
    const left = scale < 1 ? 0 : Math.round((box - w) / 2)
    return { scale, left, height: Math.round(h * scale) }
  }
  window.PipelineFit = { fit }
})()
