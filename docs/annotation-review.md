# Desktop annotation and print check

Use a fictional test sheet for each application. It contains a real PDF highlight with a comment and a free-text note with an accent. Nubo generates both using the editor's annotation code. The boxes at the bottom are printed checkboxes for marking by hand.

## Generate the sheet locally

From a clean checkout of the candidate with Node.js 24, run the following commands. Choose a new output path each time. The generator refuses to overwrite an existing file.

```sh
npm ci
node scripts/make-annotation-sample.mjs ../Nubo-annotations.pdf
```

The [automated check](../scripts/check-annotations.py) verifies both contents, print flags, normal appearances, placement and visible pixels. It cannot verify a printer driver or what a desktop application will allow a user to edit.

On the hosted Mac, the [Safari test](../scripts/check-safari.py) supplies a File to the editor input, changes the note, captures the PDF at the download boundary, checks it with pypdf and reopens it in Safari. The [PDFKit test](../scripts/check-pdfkit.swift) edits both annotations and checks their contents and print flags after saving and reopening. The operating system file dialogs, Preview and Acrobat Reader interfaces, and paper output remain outside this automated coverage.

## Check each application

Use a fresh copy for Acrobat Reader and another for Apple Preview. Record the exact build, operating system, printer and print settings. Keep the test local and turn off any cloud save option.

1. Open the sample. Check that the full sentence about the library is highlighted, the comment reads “Confirm the opening day.” and the note reads “Meet at the café at 9 am.”
2. Edit the time in the note to 10 am. Update the highlight comment to “Monday confirmed.” Record if either field is locked or unsupported. Save a separate PDF using the application’s save command. Printing to a PDF can flatten annotations.
3. Close and reopen the saved file. Verify the text and positions. In Nubo, open **Annotations**. Check which items remain visible, listed and editable, then export a copy and reopen it in the desktop reader. Record each result separately. A reader can introduce rich text, replies or flags that Nubo will preserve but cannot edit.
4. Print the edited page on paper with markups enabled. In Acrobat Reader use **Document and Markups** if available. Check the highlight, the note and the accented character against the screen. The popup comment need not appear on paper. Record clipping, overlap or letter substitution.

## Test record

| Reader | Version and OS | Open and edit | Save and reopen | Reopen in Nubo | Paper print |
| --- | --- | --- | --- | --- | --- |
| Acrobat Reader | Pending | Pending | Pending | Pending | Pending |
| Apple Preview | Pending | Pending | Pending | Pending | Pending |

The stable release still needs these results. Record issues with fictional text only. Include the exact Nubo commit and steps to reproduce. Use [private reporting](../SECURITY.md) for security concerns.
