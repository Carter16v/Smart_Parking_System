module.exports = {
  apps: [
    {
      name: "intellipark-api",
      cwd: "/var/www/intellipark_zw/apps/api",
      script: "npm",
      args: "run start",
      env: {
        NODE_ENV: "production",
      },
    },
    {
      name: "intellipark-admin",
      cwd: "/var/www/intellipark_zw/apps/admin-web",
      script: "npm",
      args: "run start",
      env: {
        NODE_ENV: "production",
      },
    },
    {
      name: "intellipark-marshal",
      cwd: "/var/www/intellipark_zw/apps/marshal-web",
      script: "npm",
      args: "run start",
      env: {
        NODE_ENV: "production",
      },
    },
  ],
};
