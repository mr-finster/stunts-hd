# The release's notes (release.sh), for the version given: docs/releases/v<version>.md when there is one, with the changelog's
# newest entry (stunts/setup.js) folded under it; without one, that entry as a list. Stops when the entry is not that
# version's, and while the file still says YOUTUBE_LINK in place of the trailer's address.
import os, re, sys, html
s = open('stunts/setup.js', encoding='utf-8').read()
new = re.search(r'<b>v([\d.]+)</b>', s)
# (the two must agree: the version was left behind once, and the release stopped with no word of why)
if new and new.group(1) != sys.argv[1]: sys.exit('desktop/package.json says v' + sys.argv[1] + ', the newest changelog entry (stunts/setup.js) is v' + new.group(1) + ': set "version" in desktop/package.json to ' + new.group(1) + ', commit, and run this again')
m = re.search(r'<b>v' + re.escape(sys.argv[1]) + r'</b>.*?<ul>(.*?)</ul>', s, re.S)
if not m: sys.exit('no changelog entry for v' + sys.argv[1] + ' in stunts/setup.js')
changes = '\n'.join('- ' + html.unescape(re.sub(r'<[^>]+>', '', li)).strip() for li in re.findall(r'<li>(.*?)</li>', m.group(1), re.S))
page = 'docs/releases/v' + sys.argv[1] + '.md'
if not os.path.exists(page): print(changes); sys.exit()
text = open(page, encoding='utf-8').read().strip()
if 'YOUTUBE_LINK' in text: sys.exit(page + ' still says YOUTUBE_LINK: put the new trailer\'s address there (https://youtu.be/...), commit, and run this again. Nothing has been released')
print(text + '\n\n<details><summary>Everything that changed</summary>\n\n' + changes + '\n\n</details>')
