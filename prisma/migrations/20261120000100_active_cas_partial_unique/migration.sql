-- Active CAS numbers are unique (decision D9). A soft-deleted product may keep its CAS
-- number, so the index covers only rows with deleted_at IS NULL. Prisma cannot declare a
-- partial index in schema.prisma, so the index lives here.
CREATE UNIQUE INDEX "products_active_cas_number_key" ON "products" ("cas_number") WHERE "deleted_at" IS NULL;
