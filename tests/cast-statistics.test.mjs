import test from "node:test";
import assert from "node:assert/strict";
import { rankMovies, emptyCastFilters, statisticsCatalog } from "../lib/castStatistics.mjs";

const main = [{ id: 2, name: "Ben" }, { id: 1, name: "Ada" }, { id: 3, name: "Clara" }];
const support = [{ id: 1, name: "Jan" }, { id: 2, name: "Kim" }];
const movies = [
  { id: 1, tag_ids: [4, 5], main_actor_ids: [1, "1", 2], supporting_actor_ids: [1], studio_id: 7, resolution_id: 9, year: 2020 },
  { id: 2, tag_ids: ["4"], main_actor_ids: [1, 3], supporting_actor_ids: [1, 2], year: 2021 },
  { id: 3, tag_ids: [5], main_actor_ids: [2], supporting_actor_ids: [2] },
  { id: 4, tag_ids: [4], main_actor_ids: null },
];

function rank(role, actors, filters) {
  return rankMovies(movies, actors, role, { ...emptyCastFilters, ...filters });
}

test("A tag ranks each role independently and each movie counts once per person", () => {
  const filter = { tag_ids: [4] };
  assert.deepEqual(rank("main_actor_ids", main, filter), {
    matchingMovies: 3,
    rows: [{ id: 1, name: "Ada", count: 2 }, { id: 2, name: "Ben", count: 1 }, { id: 3, name: "Clara", count: 1 }],
  });
  assert.deepEqual(rank("supporting_actor_ids", support, filter).rows, [
    { id: 1, name: "Jan", count: 2 }, { id: 2, name: "Kim", count: 1 },
  ]);
});

test("A supporting actor ranks leads by shared movies, even with overlapping role IDs", () => {
  assert.deepEqual(rank("main_actor_ids", main, { supporting_actor_ids: [2] }).rows, [
    { id: 1, name: "Ada", count: 1 }, { id: 2, name: "Ben", count: 1 }, { id: 3, name: "Clara", count: 1 },
  ]);
  assert.equal(rank("main_actor_ids", main, { supporting_actor_ids: [1] }).rows[0].count, 2);
});

test("All selected tags, actors and film properties must match together", () => {
  const filters = { tag_ids: [4, 5], main_actor_ids: ["1", 2], supporting_actor_ids: ["1"], studio_id: "7", resolution_id: "9", year: "2020" };
  assert.equal(rank("supporting_actor_ids", support, filters).matchingMovies, 1);
  assert.deepEqual(rank("supporting_actor_ids", support, { ...filters, year: "2021" }), { matchingMovies: 0, rows: [] });
});

test("Reset includes the full archive, including films with no recorded cast", () => {
  assert.equal(rank("main_actor_ids", main, {}).matchingMovies, movies.length);
  assert.deepEqual(rankMovies([movies[3]], support, "supporting_actor_ids", emptyCastFilters), { matchingMovies: 1, rows: [] });
});

test("Studio and year rankings count filtered movies, including records with no cast", () => {
  const catalog = statisticsCatalog([
    { tag_ids: [4], studio_id: 8, year: 2020 },
    { tag_ids: ["4"], studio_name: " alpha ", year: "2020" },
    { tag_ids: [4], studio_id: "7", year: 2022 },
    { tag_ids: [4], studio: "Beta", year: 2021 },
    { tag_ids: [4], studio_id: "missing", year: null },
    { tag_ids: [5], studio_id: 7, year: 2023 },
  ], [{ id: 8, name: "Alpha" }, { id: 7, name: "Gamma" }]);
  const filters = { ...emptyCastFilters, tag_ids: [4] };
  const studios = rankMovies(catalog.movies, catalog.studios, "studio_id", filters);
  assert.equal(studios.matchingMovies, 5);
  assert.deepEqual(studios.rows.map(({ name, count }) => [name, count]), [["Alpha", 2], ["Beta", 1], ["Gamma", 1]]);
  const years = rankMovies(catalog.movies, catalog.years, "year", filters);
  assert.equal(years.matchingMovies, 5);
  assert.deepEqual(years.rows.map(({ name, count }) => [name, count]), [["2020", 2], ["2021", 1], ["2022", 1]]);
  assert.equal(rankMovies(catalog.movies, catalog.years, "year", { ...filters, studio_id: "8" }).matchingMovies, 2);
});

test("The year axis spans the matching years and includes empty calendar years", () => {
  const catalog = statisticsCatalog([{ year: 2024 }, { year: "2021" }, { year: 2024 }, { year: null }], []);
  const timeline = (filters) => rankMovies(catalog.movies, catalog.years, "year", { ...emptyCastFilters, ...filters });
  assert.equal(timeline({}).matchingMovies, 4);
  assert.deepEqual(timeline({}).rows.map(({ name, count }) => [name, count]), [
    ["2021", 1], ["2022", 0], ["2023", 0], ["2024", 2],
  ]);
  assert.deepEqual(timeline({ year: "2024" }).rows, [{ id: "2024", name: "2024", count: 2 }]);
  assert.deepEqual(timeline({ year: "2022" }), { matchingMovies: 0, rows: [] });
});
