const indexPromises = new WeakMap()

export default function ensureYandexIdIndex(collection) {
  if (!indexPromises.has(collection)) {
    indexPromises.set(
      collection,
      collection
        .createIndex(
          { yandexId: 1 },
          {
            name: 'uniq_users_yandex_id',
            unique: true,
            partialFilterExpression: { yandexId: { $type: 'string' } },
          },
        )
        .catch((error) => {
          indexPromises.delete(collection)
          throw error
        }),
    )
  }

  return indexPromises.get(collection)
}

export const isDuplicateYandexId = (error) =>
  error?.code === 11000 && error.keyPattern?.yandexId === 1
