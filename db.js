const { join } = require('path');
const { Low } = require('lowdb');
const { JSONFile } = require('lowdb/node');

const file = join(__dirname, 'db.json');
const adapter = new JSONFile(file);
const db = new Low(adapter);

async function initialize() {
  await db.read();
  db.data ||= { users: [], posts: [], comments: [] };
  await db.write();
}

function getNextId(collection) {
  const items = db.data[collection];
  return items.length === 0 ? 1 : Math.max(...items.map(item => item.id)) + 1;
}

initialize();

module.exports = {
  db,
  getNextId
};
