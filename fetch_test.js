fetch("http://127.0.0.1:3000/api/tables/availability").then(res => {
  console.log("Status:", res.status);
  return res.text();
}).then(text => {
  console.log("Body length:", text.length);
  console.log(text.substring(0, 200));
}).catch(console.error);
