import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def main():
    directory = Path(sys.argv[1])
    with ZipFile(sys.argv[2], 'w', ZIP_DEFLATED, compresslevel=6) as archive:
        for entry in sorted(directory.rglob('*')):
            if entry.is_file() and entry.suffix != '.pdb':
                archive.write(entry, entry.relative_to(directory).as_posix())


if __name__ == '__main__':
    main()
