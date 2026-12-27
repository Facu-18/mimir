-- Separate database for integration tests, so they never touch development data.
CREATE DATABASE mimir_test OWNER mimir;
