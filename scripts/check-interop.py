"""Test format compatibility on a synthetic document. Use only temporary keys."""
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import unicodedata

import pexpect
from pypdf import PdfReader

root = Path(__file__).resolve().parents[1]
sample = root / 'public' / 'Guide.pdf'


def run_nubo(body, folder, password):
    script = """
import { readFileSync as read, writeFileSync as write } from 'node:fs';
import { init } from '@embedpdf/pdfium';
import { annotate } from './annotations.js';
import { passwordCopy } from './password-pdf.js';
import { protectPdf, unlockPdf, createKeys } from './protection.js';
const dir = process.argv[1] + '/';
const password = read(0,'utf8');
const pdf = read('public/Guide.pdf');
""" + body
    subprocess.run(['node', '--input-type=module', '-e', script, folder],
                   cwd=root, check=True, input=password.encode())


with tempfile.TemporaryDirectory() as folder:
    basic = "Ação-Café-" + secrets.token_urlsafe(24)
    run_nubo("""
const lib = await init({ wasmBinary: read('node_modules/@embedpdf/pdfium/dist/pdfium.wasm') });
lib.PDFiumExt_Init();
const reviewed = await annotate(pdf, {
  kind: 'note', text: 'Revisão de teste', point: {index:0,x:50,y:640}
});
write(dir+'Password.pdf',await passwordCopy(lib,reviewed,password));
""", folder, unicodedata.normalize("NFD", basic))
    reader = PdfReader(Path(folder, 'Password.pdf'))
    if not reader.is_encrypted or not reader.decrypt(basic.encode('utf-8')):
        raise RuntimeError('pypdf could not open the password-protected PDF')
    if shutil.which("qpdf"):
        subprocess.run(
            ["qpdf", "--password-file=-", "--check", str(Path(folder, "Password.pdf"))],
            input=(basic + "\n").encode(), check=True, stdout=subprocess.DEVNULL,
        )
        print("qpdf accepted the NFC password and checked the PDF structure.")
    original = PdfReader(sample)
    if len(reader.pages) != len(original.pages) or any(
        a.extract_text() != b.extract_text() for a, b in zip(reader.pages, original.pages)
    ):
        raise RuntimeError('Page count or text changed')
    comments = [a.get_object() for a in reader.pages[0]['/Annots']]
    if not any(a['/Subtype'] == '/FreeText' and a['/Contents'] == 'Revisão de teste'
               and a['/AP']['/N'].get_data() for a in comments):
        raise RuntimeError('The protected file is missing its note or appearance')
    print('pypdf opened an NFD input with the NFC password. Pages, text and note match.')

    phrase = secrets.token_urlsafe(32)
    run_nubo("""
const {lockedKey,recipient} = await createKeys(password);
write(dir+'test.key.age',lockedKey);
write(dir+'public.txt',recipient+'\\n');
write(dir+'Protected.pdf.age',await protectPdf(pdf,recipient));
""", folder, phrase)
    child = pexpect.spawn('age', ['-d','-i','test.key.age','-o','recovered.pdf','Protected.pdf.age'],
                          cwd=folder, timeout=90, encoding='utf-8', echo=False)
    try:
        child.expect('passphrase')
        child.sendline(phrase)
        child.expect(pexpect.EOF)
    except (pexpect.TIMEOUT, pexpect.EOF):
        raise RuntimeError('Check the age version and encrypted identity support') from None
    finally:
        child.close()
    if child.exitstatus or sample.read_bytes() != Path(folder, 'recovered.pdf').read_bytes():
        raise RuntimeError('age did not recover the original PDF')
    print('Recipient key: age opened the Nubo file. All bytes match.')
    subprocess.run(['age','-R','public.txt','-o','external.pdf.age',str(sample)],
                   cwd=folder, check=True)
    run_nubo("""
const recovered=await unlockPdf(read(dir+'external.pdf.age'),read(dir+'test.key.age'),password);
if(!pdf.equals(recovered))throw Error('PDF bytes differ');
""", folder, phrase)
    print('Recipient key: Nubo opened the age file. All bytes match.')
