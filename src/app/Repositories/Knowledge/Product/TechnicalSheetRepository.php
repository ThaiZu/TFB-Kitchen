<?php

namespace App\Kitchen\app\Repositories\Knowledge\Product;


use App\Kitchen\app\Models\Knowledge\Product\ProductDetailModel;
use App\Kitchen\core\Http\ApiClient;

class TechnicalSheetRepository
{
    public function __construct(
        private ApiClient $apiClient
    )
    {
    }

    public function getById($id, $langCode = "pl"): ?ProductDetailModel
    {
        $queryStr = "?" . http_build_query([
                'lang_code' => $langCode
            ]);

        $response = $this->apiClient->get("/products/$id/technical-sheet/raw$queryStr");

        if (!isset($response['success']) || !$response['success']) {
            return null;
        }

        $data = $response['data'] ?? null;

        if (!$data) {
            return null;
        }

        // Same source as catalogue thumbnails; do not replace technical recipe photos.
        try{
            $image=$this->apiClient->get('/products/'.(int)$id.'/webshop-image');
            if(($image['success']??false)===true)$data['object']['webshop_image']=$image['data']['image']??null;
        }catch(\Throwable $error){error_log('Kitchen product image unavailable: '.get_class($error).' ('.$error->getCode().')');}

        $data = $this->withSubrecipeSheets($data, $queryStr);

        $data['baking_available'] = false;
        $shop=(int)(\App\Kitchen\core\Support\GlobalRegistry::get('user')['shop_id'] ?? 0);
        if ($shop>0) {
            try {
                $baking=$this->apiClient->get('/shops/'.$shop.'/products/'.(int)$id.'/baking-parameters');
                $payload=$baking['data'] ?? null;
                if (($baking['success']??false)===true && is_array($payload)
                    && (int)($payload['shop_id']??0)===$shop && (int)($payload['product_id']??0)===(int)$id
                    && is_array($payload['stages']??null) && is_array($payload['local']??null)) {
                    $data['baking']=$payload;
                    $data['baking_available']=true;
                }
            } catch (\Throwable $error) { error_log('Kitchen baking parameters unavailable'); }
        }

        return new ProductDetailModel($data);
    }

    /**
     * A sub-recipe's own technical sheet (OpenAPI: GET /subrecipes/{id}/technical-sheet/raw), read for its own page: the same
     * shape as a product's sheet (object, recipe, preparation, photos, competences), so the product sheet's view shows it. Its
     * own sub-recipes are read the same way as a product's. No webshop image and no baking parameters: a sub-recipe is not
     * sold nor baked on its own. Its main photo is the sheet's main photo.
     */
    public function getSubrecipeById($id, $langCode = "pl"): ?ProductDetailModel
    {
        $queryStr = "?" . http_build_query(['lang_code' => $langCode]);
        $response = $this->apiClient->get('/subrecipes/' . (int)$id . '/technical-sheet/raw' . $queryStr);
        if (($response['success'] ?? false) !== true || !is_array($response['data'] ?? null) || !$response['data']) {
            return null;
        }
        $data = $response['data'];
        $object = is_array($data['object'] ?? null) ? $data['object'] : [];
        $object['id'] ??= (int)$id;
        $object['name'] ??= $data['recipe']['name'] ?? null;
        $photo = $data['photos']['main_photo'] ?? $data['photos']['main_photo_path'] ?? null;
        if (empty($object['main_photo_path']) && is_string($photo) && $photo !== '') $object['main_photo_path'] = $photo;
        $data['object'] = $object;
        $data['kind'] = 'subrecipe';
        return new ProductDetailModel($this->withSubrecipeSheets($data, $queryStr));
    }

    /**
     * Each sub-recipe's own technical sheet holds its mise en œuvre: preparation times and steps, photos, competences.
     * Same public route family as the product's sheet (OpenAPI: GET /subrecipes/{id}/technical-sheet/raw), one read per
     * sub-recipe, at most 12. A sheet that does not answer only leaves its card without steps.
     */
    private function withSubrecipeSheets(array $data, string $queryStr): array
    {
        $data['subrecipe_sheets'] = [];
        $ids = [];
        $collect = function ($elements) use (&$collect, &$ids) {
            foreach (is_array($elements) ? $elements : [] as $element) {
                if (!is_array($element) || ($element['type'] ?? null) !== 'sub-recipe') continue;
                $recipe = (int)($element['recipe_id'] ?? 0);
                if ($recipe > 0) $ids[$recipe] = true;
                $collect($element['elements'] ?? []);
            }
        };
        $collect($data['recipe']['elements'] ?? []);
        foreach (array_slice(array_keys($ids), 0, 12) as $recipe) {
            try {
                $sheet = $this->apiClient->get('/subrecipes/' . $recipe . '/technical-sheet/raw' . $queryStr);
                if (($sheet['success'] ?? false) === true && is_array($sheet['data'] ?? null)) {
                    $data['subrecipe_sheets'][$recipe] = array_intersect_key($sheet['data'], array_flip(['object', 'photos', 'competences', 'preparation']));
                }
            } catch (\Throwable $error) { error_log('Kitchen sub-recipe sheet unavailable: ' . get_class($error) . ' (' . $error->getCode() . ')'); }
        }
        return $data;
    }

}
