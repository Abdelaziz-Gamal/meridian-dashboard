const PALETTE = {
  main: 0x1f77b4,
  highlight: 0xd62728,
  neutral: 0x999999,
  cairo: 0xe69f00,
  hamburg: 0x0072b2,
  istanbul: 0x009e73,
};

const roots = {};

function mountRoot(id) {
  if (roots[id]) {
    roots[id].dispose();
  }
  roots[id] = am5.Root.new(id);
  roots[id].setThemes([am5themes_Animated.new(roots[id])]);
  return roots[id];
}

async function fetchJSON(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(url + " returned " + response.status);
  }
  return response.json();
}

function toQuery(filters) {
  return "?factory=" + filters.factory + "&year=" + filters.year;
}
