# The release's notes (release.sh): the changelog's newest entry (stunts/setup.js) as a list, for the version given;
# stops when that is not the newest entry's.
import re, sys, html
s = open('stunts/setup.js').read()
new = re.search(r'<b>v([\d.]+)</b>', s)
# (the two must agree: the version was left behind once, and the release stopped with no word of why)
if new and new.group(1) != sys.argv[1]: sys.exit('desktop/package.json says v' + sys.argv[1] + ', the newest changelog entry (stunts/setup.js) is v' + new.group(1) + ': set "version" in desktop/package.json to ' + new.group(1) + ', commit, and run this again')
m = re.search(r'<b>v' + re.escape(sys.argv[1]) + r'</b>.*?<ul>(.*?)</ul>', s, re.S)
if not m: sys.exit('no changelog entry for v' + sys.argv[1] + ' in stunts/setup.js')
print('\n'.join('- ' + html.unescape(re.sub(r'<[^>]+>', '', li)).strip() for li in re.findall(r'<li>(.*?)</li>', m.group(1), re.S)))
