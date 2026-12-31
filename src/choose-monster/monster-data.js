async function fetchMonsterData() {
  // Relative to the page, not the origin root, so subpath hosting works.
  const url = (typeof document !== 'undefined' && document.baseURI)
    ? new URL('monster-data.json', document.baseURI).href
    : '/monster-data.json';
  return fetch(url);
}

export async function allMonsterNames() {
  return fetchMonsterData()
    .then(response => response.json())
    .then(json => Object.keys(json));
}

export async function findMonster(name) {
  var monsterData = await fetchMonsterData()
    .then(response => response.json())
    .then(json => json[name]);

  if (monsterData) {
    return {
      name: name,
      source: monsterData.source,
      size: monsterData.size
    };
  } else {
    return {
      name: 'notrealmonster',
      source: 'MM',
      size: 'M'
    };
  }
}
