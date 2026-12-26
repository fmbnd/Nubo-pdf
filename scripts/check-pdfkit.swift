// A native framework check on an ephemeral Mac. Preview and paper output
// still need manual checks in the release checklist.
import Foundation
import PDFKit

let source = URL(fileURLWithPath: CommandLine.arguments[1])
let destination = URL(fileURLWithPath: CommandLine.arguments[2])

func annotations(_ document: PDFDocument) -> (PDFAnnotation, PDFAnnotation) {
    guard document.pageCount == 1, let page = document.page(at: 0),
          let note = page.annotations.first(where: { $0.type == "FreeText" }),
          let highlight = page.annotations.first(where: { $0.type == "Highlight" })
    else { fatalError("Expected one annotated page") }
    precondition(note.shouldPrint && highlight.shouldPrint)
    return (note, highlight)
}

guard let original = PDFDocument(url: source) else { fatalError("Cannot open Safari export") }
let (note, highlight) = annotations(original)
precondition(note.contents == "Reviewed in Safari at 10 am.")
precondition(highlight.contents == "Confirm the opening day.")
note.contents = "Meet at the café at 10 am."
highlight.contents = "Monday confirmed."
guard original.write(to: destination), let saved = PDFDocument(url: destination)
else { fatalError("Could not save and reopen PDFKit edits") }
let (updatedNote, updatedHighlight) = annotations(saved)
precondition(updatedNote.contents == note.contents)
precondition(updatedHighlight.contents == highlight.contents)
print("Apple PDFKit opened, edited, saved and reopened both annotations with print flags")
