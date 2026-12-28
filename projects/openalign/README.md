# OpenAlign

Aligns protein and DNA sequences and draws their tree, in the browser. The real Clustal Omega, ClustalW and FastTree run on your own computer, compiled to WebAssembly, so no sequence is uploaded.

## Start it

```
python3 -m http.server 8000
```

Then open http://localhost:8000. There is nothing to install or build, and any static web host works. Opening `index.html` by double-clicking does not work.

## Files it opens

| | |
|---|---|
| Alignments | FASTA, Clustal `.aln`, MSF, PHYLIP, NEXUS, Stockholm, PIR, MASE |
| Cloning programs | SnapGene `.dna` and `.prot`, Geneious `.geneious`, Serial Cloner and DNA Strider `.xdna`, Gene Construction Kit `.gck`, ApE |
| Databases | GenBank, GenPept, EMBL, UniProt |
| Sequencing reads | `.ab1`, `.scf` |
| Structures | PDB, mmCIF: the sequence of each chain |
| Trees | Newick, NEXUS |

`.gz` and `.zip` work too. If a file has annotated features, you choose what to use: the whole sequence, a gene, or a gene translated to protein. Other programs, such as Benchling, Vector NTI and DNASTAR, can export GenBank or FASTA.

## Using it

| | |
|---|---|
| Align | **Align…**; select sequences or a block first to align only those |
| Align genes without breaking codons | tick **Align as protein** |
| Select | drag over the alignment, click names, or drag along the ruler for whole columns |
| Add or remove a gap | click a position, then `Space` or `Backspace`. Residues are never deleted this way |
| Reorder, rename | drag a name, double-click a name |
| Find | a motif such as `WGKV` or `ATGNNN` (gaps are skipped), or a name; `Enter` goes to the next |
| Your own colors | **Colors**, **Your own colors**, then click the colors at the bottom |
| Tree | **Make tree…**: BioNJ, neighbor joining or UPGMA with bootstrap, or maximum likelihood with FastTree |
| Change the tree | click a node: put the root there, turn, fold, color, select its sequences |
| Start something new | click the logo, or go back in the browser. **Continue** on the front page returns to your work |
| Undo, save, find | `Ctrl/⌘ Z`, `S`, `F` |

The work survives a refresh, but not closing the tab: use **Save**.

## Good to know

- Names in a tree never overlap. If they need more room, the tree grows. A support value with no room is drawn as a dot, with the number when you point at it.
- Support from FastTree is the SH-like local support, which is not a bootstrap value.
- Midpoint rooting is a guess. If you know an outgroup, click its node and use **Put the root here**.

## Change it

Palettes are in `js/palettes.js`, file formats in `js/formats.js`, tree drawing in `js/tree.js`, distance trees in `js/nj.js`. `engines/source` has the source code of the programs and the script that builds them.

Test with `python tests/test_app.py` (needs `pip install playwright` and Chrome).
