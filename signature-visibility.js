import { AnnotationMode, OPS } from "pdfjs-dist";

// This limited operator check is advisory. White text may be intentional,
// for example on a dark background. It does not compute contrast or redact.
function paleText({ fnArray, argsArray }) {
  const stack = [];
  let state = { white: false, invisible: false };
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i],
      value = argsArray[i]?.[0];
    switch (fn) {
      case OPS.save:
      case OPS.paintFormXObjectBegin:
        stack.push({ ...state });
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        state = stack.pop() ?? { white: false, invisible: false };
        break;
      case OPS.setFillRGBColor:
        state.white = /^#(?:ff){3}$/i.test(value);
        break;
      case OPS.setFillTransparent:
        state.white = true;
        break;
      case OPS.setTextRenderingMode:
        state.invisible = value === 3 || value === 7;
        break;
      case OPS.showText:
      case OPS.showSpacedText:
        if (state.white || state.invisible) return true;
    }
  }
  return false;
}

export async function visibilityWarning(doc, active) {
  const limit = 24;
  try {
    for (let i = 1; i <= Math.min(doc.numPages, limit); i++) {
      if (!active()) return "";
      const page = await doc.getPage(i);
      const operators = await page.getOperatorList({
        annotationMode: AnnotationMode.DISABLE,
      });
      if (paleText(operators))
        return (
          "White or invisible text detected on page " +
          i +
          ". It may be hard to see."
        );
    }
    if (doc.numPages > limit)
      return (
        "Only the first " +
        limit +
        " pages were checked for white or invisible text."
      );
    return "";
  } catch {
    return "White or invisible text could not be checked on every page.";
  }
}
