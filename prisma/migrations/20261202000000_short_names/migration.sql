-- Optional short names for products and companies, shown in lists, profiles and exports.
ALTER TABLE "products" ADD COLUMN "short_name" TEXT;
ALTER TABLE "companies" ADD COLUMN "short_name" TEXT;
