import { apiRequest } from "../../lib/apiClient";

export const fetchSellerAssistantConfig = () => apiRequest("/seller-assistant/config/");

export const requestListingSuggestions = ({
  files = [],
  image_urls = [],
  notes = "",
  item_type = "",
  title = "",
  description = "",
  category_id = null,
  currency = "",
  price = "",
}) => {
  if (files.length > 0) {
    const formData = new FormData();
    files.slice(0, 3).forEach((file) => {
      if (file) formData.append("images", file);
    });
    if (image_urls.length) formData.append("image_urls", JSON.stringify(image_urls));
    if (notes) formData.append("notes", notes);
    if (item_type) formData.append("item_type", item_type);
    if (title) formData.append("title", title);
    if (description) formData.append("description", description);
    if (category_id) formData.append("category_id", category_id);
    if (currency) formData.append("currency", currency);
    if (price !== "" && price != null) formData.append("price", String(price));
    return apiRequest("/seller-assistant/suggestions/", { method: "POST", body: formData });
  }

  return apiRequest("/seller-assistant/suggestions/", {
    method: "POST",
    body: {
      image_urls,
      notes,
      item_type,
      title,
      description,
      category_id,
      currency,
      price,
    },
  });
};