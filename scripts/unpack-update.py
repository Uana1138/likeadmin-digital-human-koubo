import json
import shutil
import stat
import sys
from pathlib import Path
from zipfile import ZipFile


def unpack(archive, destination, version):
    dirs = {'scripts', 'src', 'skills'}
    files = {'package.json', 'package-lock.json', 'README.md', 'CHANGELOG.md',
             'LICENSE', 'NOTICE.md', 'THIRD_PARTY.md'}
    seen = set()
    with ZipFile(archive) as package:
        entries = package.infolist()
        if len(entries) > 10000 or sum(item.file_size for item in entries) > 512 * 1024 * 1024:
            raise ValueError('发布包的解压大小超过上限。')
        for entry in entries:
            parts = entry.filename.rstrip('/').split('/')
            if (not parts or parts[0] != 'likeadmin-koubo'
                    or any(not part or part in ('.', '..') or '\\' in part or ':' in part for part in parts)):
                raise ValueError('发布包包含无效文件路径。')
            if entry.is_dir():
                continue
            relative = parts[1:]
            kind = stat.S_IFMT(entry.external_attr >> 16)
            key = '/'.join(relative).casefold()
            if not relative or kind not in (0, stat.S_IFREG) or key in seen:
                raise ValueError('发布包包含重复条目或非普通文件。')
            seen.add(key)
            if relative[0] not in dirs and not (len(relative) == 1 and relative[0] in files):
                continue
            path = destination.joinpath(*relative)
            path.parent.mkdir(parents=True, exist_ok=True)
            with package.open(entry) as source, path.open('xb') as target:
                shutil.copyfileobj(source, target)
            if entry.external_attr >> 16 & 0o111:
                path.chmod(0o755)
    metadata = json.loads((destination / 'package.json').read_text(encoding='utf-8'))
    if (metadata['name'] != 'likeadmin-koubo' or metadata['version'] != version
            or not (destination / 'scripts/setup.mjs').is_file()
            or not (destination / 'src/mcp.mjs').is_file()
            or not (destination / 'skills/digital-human-koubo/SKILL.md').is_file()):
        raise ValueError('发布包内容或版本与已确认的更新不匹配。')


if __name__ == '__main__':
    try:
        archive, destination, version = sys.argv[1:]
        unpack(Path(archive), Path(destination), version)
    except Exception as error:
        sys.exit(str(error))
