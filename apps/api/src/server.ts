import "dotenv/config"; // must be the first import
import app from "./app";

const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, () => {
  console.log(`FieldOps AI API running on port ${PORT}`);
});
