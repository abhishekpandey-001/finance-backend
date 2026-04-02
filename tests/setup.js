/**
 * Test setup — uses jest model mocks so no live DB is needed.
 * For true integration testing locally, swap in mongodb-memory-server.
 */
module.exports = {
  connect: jest.fn().mockResolvedValue(true),
  disconnect: jest.fn().mockResolvedValue(true),
  clearCollections: jest.fn().mockResolvedValue(true),
};
