<?php
// Recipe quantities on the product sheet: the elements of a sub-recipe are shown for what the product needs, not for the
// sub-recipe's own batch. The API gives required_quantity for that (1000 g × 130 g ÷ 1365 g batch = 95,238 g); without it, the same
// ratio is worked out from the sub-recipe's yield, or from its elements in its unit. Writes kitchen-recipe.html for the browser check.
require __DIR__.'/../vendor/autoload.php';
$_SERVER['SERVER_NAME']='localhost';$_SERVER['REQUEST_METHOD']='GET';$_GET['url']='knowledge/products/501';
foreach(['JWT_SECRET','JWT_ISSUER','JWT_ACCESS_TOKEN_EXPIRY','JWT_REFRESH_TOKEN_EXPIRY','DEFAULT_COUNTRY','CURRENCY','CURRENCY_SYMBOL','APP_NAME','APP_DESC'] as $key)$_ENV[$key]='';
require __DIR__.'/../config/app.php';require __DIR__.'/../src/core/Support/functions.php';
use App\Kitchen\core\Support\{GlobalRegistry,DeviceMode,ShopClock};
use App\Kitchen\app\Models\Knowledge\Product\ProductDetailModel;
GlobalRegistry::set('user',['shop_id'=>2,'device_id'=>7]);DeviceMode::rules()->applyConfig(null);ShopClock::remember(2,'2026-12-05');
$container=require __DIR__.'/../src/core/Container/Container.php';$controller=$container->get(\App\Kitchen\app\Http\Controllers\Controller::class);
$count=0;$check=function($ok,$message)use(&$count){++$count;if(!$ok)throw new RuntimeException($message);};
$dir=getenv('KITCHEN_DAY_FIXTURE_DIR')?:sys_get_temp_dir().'/kitchen-day-mvp';if(!is_dir($dir))mkdir($dir,0777,true);

$ing=fn($id,$name,$q,$unit='g',$required=null,$allergens=[])=>['ingredient_id'=>$id,'name'=>$name,'type'=>'ingredient','recipe_quantity'=>$q,'required_quantity'=>$required,'unit_name'=>$unit,'allergens'=>$allergens];
$recipe=['id'=>701,'name'=>'Bûche praliné','is_subrecipe'=>0,'yield_quantity'=>1,'id_unit'=>3,'elements'=>[
 $ing(1,'Insert praliné',1,'pcs',1),
 // With its yield and the API's required quantities: 240 g × 150 g ÷ 1040 g = 34,615 g.
 ['recipe_id'=>702,'name'=>'Enrobage noisette','type'=>'sub-recipe','recipe_quantity'=>150,'yield_quantity'=>1040,'unit_name'=>'g','elements'=>[
  $ing(2,'Noisettes concassées',240,'g',34.615,['nuts']),$ing(3,'Chocolat noir',300,'g',43.269),$ing(4,'Chocolat au lait',300,'g',43.269,['milk']),$ing(5,'Huile de pépins',120,'g',17.308),
  // A sub-recipe inside: its elements without required quantities, worked out from its yield.
  ['recipe_id'=>703,'name'=>'Praliné maison','type'=>'sub-recipe','recipe_quantity'=>80,'yield_quantity'=>200,'unit_name'=>'g','elements'=>[$ing(6,'Noisettes',100),$ing(7,'Sucre',100)]],
 ]],
 // Without a yield: the elements in grams make the batch, 1300 g.
 ['recipe_id'=>704,'name'=>'Ganache montée','type'=>'sub-recipe','recipe_quantity'=>50,'yield_quantity'=>null,'unit_name'=>'g','elements'=>[$ing(8,'Chocolat blanc',300),$ing(9,'Crème 35 %',1000,'g',null,['milk'])]],
 // Without a yield and in another unit: the batch is unknown, the element stays as entered.
 ['recipe_id'=>705,'name'=>'Décor','type'=>'sub-recipe','recipe_quantity'=>1,'yield_quantity'=>null,'unit_name'=>'pcs','elements'=>[$ing(10,'Pâte d’amande',30)]],
]];
$data=['object'=>['id'=>501,'name'=>'Bûche praliné 16 cm'],'recipe'=>$recipe,'baking_available'=>false,'baking'=>['stages'=>[],'local'=>[]]];
$base=fn($xp,$name)=>$xp->evaluate('string(//div[contains(@class,"fiche-info-row")][span[contains(normalize-space(.),"'.$name.'")]]//*[@data-kux-ingredient]/@data-kux-ingredient)');
foreach(['fr','pl','en','nl','it'] as $lang){
 GlobalRegistry::set('lang_code',$lang);ob_start();$controller->view('knowledge/product/detail',['product'=>new ProductDetailModel($data)]);$html=ob_get_clean();
 $dom=new DOMDocument();@$dom->loadHTML('<?xml encoding="utf-8">'.$html);$xp=new DOMXPath($dom);
 $near=fn($name,$value)=>$check(abs((float)$base($xp,$name)-$value)<0.001,$lang.': '.$name.' is '.$value.' for one piece, not '.$base($xp,$name));
 $check($xp->query('//input[@id="ficheRecipePieces"]')->length===1,'The piece count is there');
 $near('Insert praliné',1);$near('Enrobage noisette',150);
 $near('Noisettes concassées',34.615);$near('Chocolat noir',43.269);$near('Huile de pépins',17.308);
 $near('Praliné maison',80*150/1040);$near('Sucre',100*(80*150/1040)/200);
 $near('Ganache montée',50);$near('Chocolat blanc',300*50/1300);$near('Crème 35 %',1000*50/1300);
 $check($xp->query('//div[contains(@class,"fiche-info-row")][span[contains(.,"Pâte d’amande")]]//*[@data-kux-ingredient]')->length===0,'Without a batch, the element is not scaled');
 $check(str_contains($xp->evaluate('string(//div[contains(@class,"fiche-info-row")][span[contains(.,"Pâte d’amande")]])'),'30 g'),'It stays as entered');
 $check($xp->query('//*[@data-kux-depth="2"]')->length===2,'A sub-recipe inside a sub-recipe is listed, one step further in');
 $check($xp->query('//*[contains(@class,"kux-recipe-sub")]')->length===4,'Each sub-recipe has its band');
 if($lang==='fr')file_put_contents($dir.'/kitchen-recipe.html',$html);
}
echo "PASS: $count recipe quantity checks\n";
