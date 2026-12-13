import shapeCatalogData from '../../../shape-catalog.json' with { type: 'json' };
import shapeIndexData from '../../../shape-index.json' with { type: 'json' };

function buildShapeTitleTable() {
  const table = Object.create(null);
  for (const shapeId of Object.keys(shapeIndexData)) {
    const entry = shapeCatalogData[shapeId];
    table[shapeId] = entry && entry.title ? entry.title : shapeId;
  }
  return table;
}

const shapeTitles = buildShapeTitleTable();

export { shapeTitles as SHAPE_TITLES };
