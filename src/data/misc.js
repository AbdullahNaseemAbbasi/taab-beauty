export const orderStatuses = [
  { id: "created", label: "Order Placed" },
  { id: "confirmed", label: "Confirmed" },
  { id: "processing", label: "Processing" },
  { id: "packed", label: "Packed" },
  { id: "shipped", label: "Shipped" },
  { id: "out_for_delivery", label: "Out for Delivery" },
  { id: "delivered", label: "Delivered" },
];

export const terminalStatuses = {
  cancelled: "Cancelled",
  failed: "Payment Failed",
  returned: "Returned",
  refunded: "Refunded",
};

export const cities = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Hyderabad", "Quetta", "Sialkot", "Gujranwala", "Sukkur", "Other"];

/* Fills in the province at checkout; any other city can be typed and its province chosen. */
export const cityProvince = {
  Karachi: "Sindh", Hyderabad: "Sindh", Sukkur: "Sindh", Larkana: "Sindh", Nawabshah: "Sindh", "Mirpur Khas": "Sindh",
  Lahore: "Punjab", Rawalpindi: "Punjab", Faisalabad: "Punjab", Multan: "Punjab", Sialkot: "Punjab", Gujranwala: "Punjab", Gujrat: "Punjab", Sargodha: "Punjab", Bahawalpur: "Punjab", Sahiwal: "Punjab", Sheikhupura: "Punjab", Jhelum: "Punjab", "Rahim Yar Khan": "Punjab", "Dera Ghazi Khan": "Punjab",
  Islamabad: "Islamabad Capital Territory",
  Peshawar: "Khyber Pakhtunkhwa", Abbottabad: "Khyber Pakhtunkhwa", Mardan: "Khyber Pakhtunkhwa", Swat: "Khyber Pakhtunkhwa", Kohat: "Khyber Pakhtunkhwa",
  Quetta: "Balochistan", Gwadar: "Balochistan",
  Muzaffarabad: "Azad Kashmir", Mirpur: "Azad Kashmir",
  Gilgit: "Gilgit-Baltistan", Skardu: "Gilgit-Baltistan",
};
